from datetime import date, datetime
import hmac

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

from config import DB_FILE, fmt_dias, fmt_h, get_app_password
from database import (
    adicionar_folga,
    adicionar_ganha,
    atualizar_folga,
    atualizar_ganha,
    carregar_configs,
    carregar_tabelas,
    excluir_registro,
    gerar_backup_bytes,
    inicializar_banco,
    recalcular_tudo,
    restaurar_backup,
    salvar_configs,
)
from engine import analisar_vencimento, calcular_evolucao_diaria, simular_folga
from export import gerar_excel_bytes
from ui_components import (
    build_calendar_heatmap,
    build_monthly_chart,
    inject_custom_css,
    render_hero_header,
    render_kpi_cards,
    render_origin_chips,
)

# ==========================================
# CONFIGURAÇÃO DA PÁGINA & TEMA
# ==========================================
st.set_page_config(page_title="Dashboard de Horas", page_icon="⚡", layout="wide")
inject_custom_css()


# ==========================================
# PROTEÇÃO COM SENHA
# ==========================================
def verificar_autenticacao() -> None:
    app_password = get_app_password()
    if app_password is None:
        st.title("⚡ Sistema de Horas")
        st.error(
            "⚠️ Arquivo `.streamlit/secrets.toml` não encontrado ou sem `APP_PASSWORD`. "
            "Renomeie `.streamlit/secrets.toml.example` para `.streamlit/secrets.toml` e defina sua senha."
        )
        st.stop()

    if "autenticado" not in st.session_state:
        st.session_state.autenticado = False

    if not st.session_state.autenticado:
        _, col_c, _ = st.columns([1, 1.1, 1])
        with col_c:
            st.markdown(
                '<div class="hero-card" style="justify-content:center; text-align:center; margin-top:3rem;">'
                '<div><div class="hero-title">⚡ Banco de Horas</div>'
                '<div class="hero-sub">Acesso restrito · Introduz a tua senha</div></div>'
                "</div>",
                unsafe_allow_html=True,
            )
            with st.form("login_form"):
                senha = st.text_input("Senha", type="password", label_visibility="collapsed", placeholder="Senha de acesso")
                entrar = st.form_submit_button("Entrar no Dashboard", type="primary", width="stretch")
            if entrar:
                if hmac.compare_digest(senha, app_password):
                    st.session_state.autenticado = True
                    st.rerun()
                else:
                    st.error("❌ Senha incorreta!")
        st.stop()


verificar_autenticacao()
inicializar_banco(DB_FILE)
configs = carregar_configs(DB_FILE)
HORAS_POR_DIA = float(configs["horas_por_dia"])
DATA_CORTE_REGRA = configs["data_corte_regra"]
HORAS_PADRAO_FERIADO = float(configs["horas_padrao_feriado"])
VALIDADE_MESES = int(float(configs["validade_meses"]))


@st.cache_data
def _excel_cache(db_path: str, horas_dia: float, _cache_buster: int) -> bytes:
    return gerar_excel_bytes(db_path, horas_por_dia=horas_dia)


if "cache_buster" not in st.session_state:
    st.session_state.cache_buster = 0


def _invalidar_cache() -> None:
    st.session_state.cache_buster += 1
    st.cache_data.clear()


# ==========================================
# MODAIS DE EDIÇÃO / EXCLUSÃO DIRETA
# ==========================================
@st.dialog("✏️ Editar ou Excluir Entrada")
def modal_editar_ganha(reg: dict) -> None:
    data_val = datetime.strptime(str(reg["data"]), "%Y-%m-%d").date()
    with st.form("form_modal_ganha"):
        nova_data = st.date_input("📅 Data", value=data_val, format="DD/MM/YYYY")
        novo_tipo = st.selectbox(
            "Tipo",
            ["Feriado", "Tolerância"],
            index=0 if reg["tipo"] == "Feriado" else 1,
        )
        c1, c2 = st.columns(2)
        with c1:
            novas_ht = st.number_input(
                "Trabalhadas", min_value=0.5, step=0.5, value=float(reg["horas_trabalhadas"])
            )
        with c2:
            novas_hg = st.number_input(
                "Ganhas", min_value=0.5, step=0.5, value=float(reg["horas_ganhas"])
            )
        nova_obs = st.text_input("Observação", value=str(reg["observacao"] or ""))
        salvar = st.form_submit_button("💾 Guardar Alterações", type="primary", width="stretch")

    if salvar:
        atualizar_ganha(
            int(reg["id"]),
            nova_data.strftime("%Y-%m-%d"),
            novo_tipo,
            float(novas_ht),
            float(novas_hg),
            nova_obs,
            DB_FILE,
        )
        _invalidar_cache()
        st.rerun()

    st.divider()
    confirmar = st.checkbox("Confirmo que quero excluir este registo", key="del_g_modal")
    if st.button("🗑️ Excluir Entrada", disabled=not confirmar, width="stretch"):
        excluir_registro("ganhas", int(reg["id"]), DB_FILE)
        _invalidar_cache()
        st.rerun()


@st.dialog("✏️ Editar ou Excluir Folga")
def modal_editar_folga(reg: dict) -> None:
    data_val = datetime.strptime(str(reg["data_folga"]), "%Y-%m-%d").date()
    with st.form("form_modal_folga"):
        nova_data = st.date_input("📅 Data da Folga", value=data_val, format="DD/MM/YYYY")
        novas_hu = st.number_input(
            "Horas Utilizadas", min_value=0.5, step=0.5, value=float(reg["horas_usadas"])
        )
        nova_obs = st.text_input("Observação", value=str(reg["observacao"] or ""))
        salvar = st.form_submit_button("💾 Guardar Alterações", type="primary", width="stretch")

    if salvar:
        atualizar_folga(
            int(reg["id"]),
            nova_data.strftime("%Y-%m-%d"),
            float(novas_hu),
            nova_obs,
            DB_FILE,
        )
        _invalidar_cache()
        st.rerun()

    st.divider()
    confirmar = st.checkbox("Confirmo que quero excluir esta folga", key="del_f_modal")
    if st.button("🗑️ Excluir Folga", disabled=not confirmar, width="stretch"):
        excluir_registro("folgas", int(reg["id"]), DB_FILE)
        _invalidar_cache()
        st.rerun()


# ==========================================
# BARRA LATERAL (AÇÕES RÁPIDAS & BACKUP)
# ==========================================
df_ganhas_sb, df_folgas_sb = carregar_tabelas(DB_FILE)

st.sidebar.header("🕹️ Ações do Sistema")
tab_ganhar, tab_gozar, tab_editar = st.sidebar.tabs(["➕ Ganhar", "➖ Gozar", "✏️ Editar"])

with tab_ganhar:
    tipo_trab = st.selectbox("Tipo", ["Feriado", "Tolerância"], key="sb_tipo")
    with st.form("form_ganhar", clear_on_submit=True):
        data_trab = st.date_input("📅 Data do Trabalho", value=date.today(), format="DD/MM/YYYY")
        col_a, col_b = st.columns(2)
        with col_a:
            horas_trab = st.number_input("Trabalhadas", min_value=0.5, step=0.5, value=HORAS_POR_DIA)
        padrao_ganhas = HORAS_POR_DIA if tipo_trab == "Tolerância" else HORAS_PADRAO_FERIADO
        with col_b:
            horas_ganhas_in = st.number_input("Ganhas", min_value=0.5, step=0.5, value=padrao_ganhas)
        obs_trab = st.text_input("📝 Observação", placeholder="Ex: Feriado 25 de Abril")
        submitted_g = st.form_submit_button("Adicionar 💰", type="primary", width="stretch")

    if submitted_g:
        adicionar_ganha(
            data_trab.strftime("%Y-%m-%d"),
            tipo_trab,
            float(horas_trab),
            float(horas_ganhas_in),
            obs_trab,
            DB_FILE,
        )
        _invalidar_cache()
        st.sidebar.success("✅ Entrada adicionada!")
        st.rerun()

with tab_gozar:
    with st.form("form_gozar", clear_on_submit=True):
        data_folga = st.date_input("📅 Data da Folga", value=date.today(), format="DD/MM/YYYY")
        horas_usadas = st.number_input("Horas Utilizadas", min_value=0.5, step=0.5, value=HORAS_POR_DIA)
        obs_folga = st.text_input("📝 Observação", placeholder="Ex: Folga combinada com chefe")
        submitted_f = st.form_submit_button("Registrar Folga 🚀", type="primary", width="stretch")

    if submitted_f:
        adicionar_folga(
            data_folga.strftime("%Y-%m-%d"),
            float(horas_usadas),
            obs_folga,
            DB_FILE,
        )
        _invalidar_cache()
        st.sidebar.success("✅ Folga registrada!")
        st.rerun()

with tab_editar:
    tipo_ed = st.selectbox("O que editar/excluir?", ["Dia Trabalhado", "Folga Gozada"], key="sb_tipo_ed")
    if tipo_ed == "Dia Trabalhado":
        if not df_ganhas_sb.empty:
            df_ed_g = df_ganhas_sb.sort_values(by=["data", "id"], ascending=[False, False])
            op_g = {
                int(r["id"]): f"{pd.to_datetime(r['data']).strftime('%d/%m/%Y')} · {r['tipo']} ({fmt_h(r['horas_ganhas'])})"
                for _, r in df_ed_g.iterrows()
            }
            id_ed_g = st.selectbox("Registo:", list(op_g.keys()), format_func=lambda x: op_g[x], key="sb_sel_g")
            reg_g = df_ed_g[df_ed_g["id"] == id_ed_g].iloc[0]
            with st.form("sb_form_ed_g"):
                ed_data_g = st.date_input("Data", value=datetime.strptime(str(reg_g["data"]), "%Y-%m-%d").date(), format="DD/MM/YYYY")
                ed_tipo_g = st.selectbox("Tipo", ["Feriado", "Tolerância"], index=0 if reg_g["tipo"] == "Feriado" else 1)
                c1, c2 = st.columns(2)
                with c1:
                    ed_ht = st.number_input("Trab.", min_value=0.5, step=0.5, value=float(reg_g["horas_trabalhadas"]))
                with c2:
                    ed_hg = st.number_input("Ganhas", min_value=0.5, step=0.5, value=float(reg_g["horas_ganhas"]))
                ed_obs_g = st.text_input("Obs.", value=str(reg_g["observacao"] or ""))
                if st.form_submit_button("💾 Guardar", type="primary", width="stretch"):
                    atualizar_ganha(id_ed_g, ed_data_g.strftime("%Y-%m-%d"), ed_tipo_g, float(ed_ht), float(ed_hg), ed_obs_g, DB_FILE)
                    _invalidar_cache()
                    st.sidebar.success("✅ Atualizado!")
                    st.rerun()
            conf_g = st.checkbox("Confirmar exclusão", key="sb_conf_g")
            if st.button("🗑️ Excluir Entrada", disabled=not conf_g, width="stretch"):
                excluir_registro("ganhas", id_ed_g, DB_FILE)
                _invalidar_cache()
                st.sidebar.success("✅ Excluído!")
                st.rerun()
        else:
            st.info("Sem entradas para editar.")
    else:
        if not df_folgas_sb.empty:
            df_ed_f = df_folgas_sb.sort_values(by=["data_folga", "id"], ascending=[False, False])
            op_f = {
                int(r["id"]): f"{pd.to_datetime(r['data_folga']).strftime('%d/%m/%Y')} ({fmt_h(r['horas_usadas'])})"
                for _, r in df_ed_f.iterrows()
            }
            id_ed_f = st.selectbox("Folga:", list(op_f.keys()), format_func=lambda x: op_f[x], key="sb_sel_f")
            reg_f = df_ed_f[df_ed_f["id"] == id_ed_f].iloc[0]
            with st.form("sb_form_ed_f"):
                ed_data_f = st.date_input("Data", value=datetime.strptime(str(reg_f["data_folga"]), "%Y-%m-%d").date(), format="DD/MM/YYYY")
                ed_hu = st.number_input("Horas", min_value=0.5, step=0.5, value=float(reg_f["horas_usadas"]))
                ed_obs_f = st.text_input("Obs.", value=str(reg_f["observacao"] or ""))
                if st.form_submit_button("💾 Guardar", type="primary", width="stretch"):
                    atualizar_folga(id_ed_f, ed_data_f.strftime("%Y-%m-%d"), float(ed_hu), ed_obs_f, DB_FILE)
                    _invalidar_cache()
                    st.sidebar.success("✅ Folga atualizada!")
                    st.rerun()
            conf_f = st.checkbox("Confirmar exclusão", key="sb_conf_f")
            if st.button("🗑️ Excluir Folga", disabled=not conf_f, width="stretch"):
                excluir_registro("folgas", id_ed_f, DB_FILE)
                _invalidar_cache()
                st.sidebar.success("✅ Folga excluída!")
                st.rerun()
        else:
            st.info("Sem folgas para editar.")

st.sidebar.divider()
st.sidebar.download_button(
    label="📥 Relatório Excel (RH)",
    data=_excel_cache(DB_FILE, HORAS_POR_DIA, st.session_state.cache_buster),
    file_name="Relatorio_Horas_Extras.xlsx",
    mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    width="stretch",
)
st.sidebar.download_button(
    label="💾 Backup do Banco (.db)",
    data=gerar_backup_bytes(DB_FILE),
    file_name=f"backup_horas_{datetime.today().strftime('%Y%m%d_%H%M')}.db",
    mime="application/octet-stream",
    width="stretch",
)

with st.sidebar.expander("♻️ Restaurar / Manutenção"):
    arquivo_up = st.file_uploader("Enviar backup (.db)", type=["db"], key="up_backup")
    if arquivo_up is not None and st.button("Confirmar Restauração", width="stretch"):
        try:
            restaurar_backup(arquivo_up.getvalue(), DB_FILE)
            _invalidar_cache()
            st.sidebar.success("✅ Backup restaurado!")
            st.rerun()
        except Exception as exc:
            st.sidebar.error(f"Erro ao restaurar: {exc}")

    if st.button("⚙️ Recalcular Histórico", width="stretch"):
        recalcular_tudo(DB_FILE)
        _invalidar_cache()
        st.sidebar.success("✅ Recalculado!")
        st.rerun()

st.sidebar.divider()
if st.sidebar.button("🔒 Sair", width="stretch"):
    st.session_state.autenticado = False
    st.rerun()


# ==========================================
# ÁREA PRINCIPAL — DASHBOARD
# ==========================================
try:
    df_ganhas, df_folgas = carregar_tabelas(DB_FILE)

    total_gozadas = float(df_folgas["horas_usadas"].sum()) if not df_folgas.empty else 0.0
    total_restante = float(df_ganhas["saldo_restante"].sum()) if not df_ganhas.empty else 0.0
    total_ganhas = total_gozadas + total_restante

    saldo_tolerancia = (
        float(
            df_ganhas[df_ganhas["tipo"].str.contains("Toler", case=False, na=False)][
                "saldo_restante"
            ].sum()
        )
        if not df_ganhas.empty
        else 0.0
    )
    saldo_feriado = (
        float(
            df_ganhas[df_ganhas["tipo"].str.contains("Feriado", case=False, na=False)][
                "saldo_restante"
            ].sum()
        )
        if not df_ganhas.empty
        else 0.0
    )

    df_antigas, total_antigas = analisar_vencimento(df_ganhas, validade_meses=VALIDADE_MESES)
    render_hero_header(total_restante, HORAS_POR_DIA, total_antigas, VALIDADE_MESES)
    render_kpi_cards(
        total_ganhas,
        total_gozadas,
        saldo_tolerancia,
        saldo_feriado,
        total_restante,
        HORAS_POR_DIA,
    )

    if not df_folgas.empty and df_folgas["origem"].str.contains("Faltou", na=False).any():
        st.error("⚠️ Existem folgas no histórico com saldo insuficiente na data em que foram gozadas.")

    tab_dash, tab_hist, tab_sim, tab_cfg = st.tabs(
        ["📊 Visão Geral", "🗃️ Histórico & Edição", "🧮 Resumo & Simulador", "⚙️ Configurações"]
    )

    # --- TAB 1: VISÃO GERAL ---
    with tab_dash:
        col_graf1, col_graf2 = st.columns([1, 1.35])
        with col_graf1:
            st.markdown("#### 🥧 Composição do Saldo")
            df_saldo = pd.DataFrame(
                {"Tipo": ["Tolerância", "Feriado"], "Horas": [saldo_tolerancia, saldo_feriado]}
            )
            if df_saldo["Horas"].sum() > 0:
                fig_pie = px.pie(
                    df_saldo,
                    values="Horas",
                    names="Tipo",
                    hole=0.55,
                    color_discrete_sequence=["#34D399", "#38BDF8"],
                )
                fig_pie.update_traces(
                    texttemplate="%{label}<br><b>%{value}h</b> (%{percent})",
                    textposition="outside",
                    hovertemplate="<b>%{label}</b><br>Disponível: %{value}h<extra></extra>",
                )
                fig_pie.update_layout(
                    template="plotly_dark",
                    paper_bgcolor="rgba(0,0,0,0)",
                    plot_bgcolor="rgba(0,0,0,0)",
                    showlegend=True,
                    legend=dict(orientation="h", yanchor="bottom", y=-0.15, xanchor="center", x=0.5),
                    margin=dict(l=10, r=10, t=20, b=30),
                    annotations=[
                        dict(
                            text=f"<b>{fmt_h(total_restante)}</b><br>livres",
                            x=0.5,
                            y=0.5,
                            font_size=15,
                            showarrow=False,
                        )
                    ],
                )
                st.plotly_chart(fig_pie, width="stretch")
            else:
                st.info("Não tens saldo de horas disponível no momento.")

        with col_graf2:
            st.markdown("#### 📅 Dias Trabalhados Ainda Abertos")
            df_pos = df_ganhas[df_ganhas["saldo_restante"] > 0].copy() if not df_ganhas.empty else pd.DataFrame()
            if not df_pos.empty:
                df_pos["data_dt"] = pd.to_datetime(df_pos["data"])
                df_pos = df_pos.sort_values(["data_dt", "id"])
                df_pos["label_data"] = df_pos["data_dt"].dt.strftime("%d/%m/%Y")
                df_pos["obs_show"] = df_pos["observacao"].fillna("").replace("", "Sem observação")
                fig_bar = px.bar(
                    df_pos,
                    x="label_data",
                    y="saldo_restante",
                    color="tipo",
                    text="saldo_restante",
                    custom_data=["obs_show"],
                    color_discrete_map={"Tolerância": "#34D399", "Feriado": "#38BDF8"},
                    labels={"label_data": "Dia", "saldo_restante": "Horas", "tipo": "Tipo"},
                )
                fig_bar.update_traces(
                    texttemplate="%{text}h",
                    textposition="outside",
                    hovertemplate="<b>%{x}</b><br>Disponível: %{y}h<br>Obs: %{customdata[0]}<extra></extra>",
                )
                fig_bar.update_layout(
                    template="plotly_dark",
                    paper_bgcolor="rgba(0,0,0,0)",
                    plot_bgcolor="rgba(0,0,0,0)",
                    xaxis_tickangle=-40,
                    legend_title="",
                    margin=dict(l=10, r=10, t=20, b=20),
                )
                st.plotly_chart(fig_bar, width="stretch")
            else:
                st.info("Nenhum saldo restante para exibir.")

        st.divider()
        col_ev_h, col_ev_r = st.columns([2.5, 1])
        with col_ev_h:
            st.markdown("#### 📈 Evolução do Saldo ao Longo do Tempo")
        with col_ev_r:
            janela = st.segmented_control(
                "Período",
                ["3M", "6M", "1A", "Tudo"],
                default="Tudo",
                label_visibility="collapsed",
            )

        df_ev = calcular_evolucao_diaria(df_ganhas, df_folgas)
        if not df_ev.empty:
            if janela and janela != "Tudo":
                meses_map = {"3M": 3, "6M": 6, "1A": 12}
                corte_ev = pd.Timestamp(date.today()) - pd.DateOffset(months=meses_map[janela])
                df_ev = df_ev[df_ev["data"] >= corte_ev]

            fig_ev = go.Figure()
            fig_ev.add_trace(
                go.Scatter(
                    x=df_ev["data"],
                    y=df_ev["Saldo Disponível"],
                    name="Saldo Disponível",
                    mode="lines",
                    fill="tozeroy",
                    line=dict(color="#38BDF8", width=2.5),
                    fillcolor="rgba(56, 189, 248, 0.16)",
                )
            )
            fig_ev.add_trace(
                go.Scatter(
                    x=df_ev["data"],
                    y=df_ev["Horas Ganhas (acum.)"],
                    name="Horas Ganhas (acum.)",
                    mode="lines",
                    line=dict(color="#10B981", width=2),
                )
            )
            fig_ev.add_trace(
                go.Scatter(
                    x=df_ev["data"],
                    y=df_ev["Horas Gozadas (acum.)"],
                    name="Horas Gozadas (acum.)",
                    mode="lines",
                    line=dict(color="#F43F5E", width=2),
                )
            )
            fig_ev.update_layout(
                template="plotly_dark",
                paper_bgcolor="rgba(0,0,0,0)",
                plot_bgcolor="rgba(0,0,0,0)",
                xaxis_title="",
                yaxis_title="Horas",
                hovermode="x unified",
                legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="right", x=1),
                margin=dict(l=10, r=10, t=25, b=10),
            )
            st.plotly_chart(fig_ev, width="stretch")
        else:
            st.info("Ainda não há lançamentos para gerar o gráfico de evolução.")

        st.divider()
        anos_g = pd.to_datetime(df_ganhas["data"]).dt.year.tolist() if not df_ganhas.empty else []
        anos_f = pd.to_datetime(df_folgas["data_folga"]).dt.year.tolist() if not df_folgas.empty else []
        anos_cal = sorted(set(anos_g + anos_f + [date.today().year]), reverse=True)

        c_cal1, c_cal2 = st.columns([3, 1])
        with c_cal1:
            st.markdown("#### 🗓️ Mapa de Atividade Anual (Ganhas vs Folgas)")
        with c_cal2:
            ano_cal = st.selectbox("Ano do mapa", anos_cal, label_visibility="collapsed", key="ano_cal")
        st.plotly_chart(build_calendar_heatmap(df_ganhas, df_folgas, int(ano_cal)), width="stretch")

    # --- TAB 2: HISTÓRICO & EDIÇÃO DIRETA ---
    with tab_hist:
        st.caption("💡 Clique em qualquer linha da tabela para editar ou excluir o lançamento diretamente.")
        anos_disponiveis = sorted(set(anos_g + anos_f), reverse=True)

        col_f1, col_f2 = st.columns([1, 2])
        with col_f1:
            ano_filtro = st.selectbox("🔍 Filtrar por ano:", ["Todos"] + [str(a) for a in anos_disponiveis])
        with col_f2:
            busca_txt = st.text_input("🔎 Buscar por observação, tipo ou origem:", placeholder="Digite para filtrar...")

        tab_hg, tab_hf = st.tabs(["🟢 Dias Trabalhados (Entradas)", "🔴 Folgas Gozadas (Saídas)"])

        with tab_hg:
            if not df_ganhas.empty:
                df_g_view = df_ganhas.copy()
                if ano_filtro != "Todos":
                    df_g_view = df_g_view[pd.to_datetime(df_g_view["data"]).dt.year == int(ano_filtro)]
                if busca_txt:
                    mask = (
                        df_g_view["tipo"].astype(str).str.contains(busca_txt, case=False, na=False)
                        | df_g_view["observacao"].astype(str).str.contains(busca_txt, case=False, na=False)
                    )
                    df_g_view = df_g_view[mask]

                df_g_view = df_g_view.sort_values(by=["data", "id"], ascending=[False, False]).reset_index(drop=True)
                df_g_display = df_g_view[["data", "tipo", "horas_trabalhadas", "horas_ganhas", "saldo_restante", "observacao"]].copy()
                df_g_display["data"] = pd.to_datetime(df_g_display["data"]).dt.strftime("%d/%m/%Y")
                df_g_display.columns = ["Data", "Tipo", "Trabalhadas", "Ganhas", "Saldo Restante", "Observação"]

                sel_g = st.dataframe(
                    df_g_display,
                    width="stretch",
                    hide_index=True,
                    on_select="rerun",
                    selection_mode="single-row",
                    key="tbl_ganhas",
                )
                if sel_g.selection.rows:
                    idx = sel_g.selection.rows[0]
                    reg_sel = df_g_view.iloc[idx].to_dict()
                    if st.button("✏️ Editar / Excluir Entrada Selecionada", type="primary"):
                        modal_editar_ganha(reg_sel)
            else:
                st.info("Nenhum dia trabalhado registado.")

        with tab_hf:
            if not df_folgas.empty:
                df_f_view = df_folgas.copy()
                if ano_filtro != "Todos":
                    df_f_view = df_f_view[pd.to_datetime(df_f_view["data_folga"]).dt.year == int(ano_filtro)]
                if busca_txt:
                    mask = (
                        df_f_view["origem"].astype(str).str.contains(busca_txt, case=False, na=False)
                        | df_f_view["observacao"].astype(str).str.contains(busca_txt, case=False, na=False)
                    )
                    df_f_view = df_f_view[mask]

                df_f_view = df_f_view.sort_values(by=["data_folga", "id"], ascending=[False, False]).reset_index(drop=True)
                df_f_display = df_f_view[["data_folga", "horas_usadas", "origem", "observacao"]].copy()
                df_f_display["data_folga"] = pd.to_datetime(df_f_display["data_folga"]).dt.strftime("%d/%m/%Y")
                df_f_display.columns = ["Data da Folga", "Horas Descontadas", "Origem (FIFO)", "Observação"]

                sel_f = st.dataframe(
                    df_f_display,
                    width="stretch",
                    hide_index=True,
                    on_select="rerun",
                    selection_mode="single-row",
                    key="tbl_folgas",
                )
                if sel_f.selection.rows:
                    idx = sel_f.selection.rows[0]
                    reg_sel = df_f_view.iloc[idx].to_dict()
                    if st.button("✏️ Editar / Excluir Folga Selecionada", type="primary"):
                        modal_editar_folga(reg_sel)
            else:
                st.info("Nenhuma folga registada.")

    # --- TAB 3: RESUMO MENSAL & SIMULADOR ---
    with tab_sim:
        st.markdown("#### 🔮 Simulador de Folga")
        st.caption("Simule uma folga futura sem alterar o banco de dados para ver de onde as horas serão descontadas.")
        col_s1, col_s2, col_s3 = st.columns([1, 1, 2])
        with col_s1:
            sim_data = st.date_input("Data pretendida", value=date.today(), format="DD/MM/YYYY", key="sim_data")
        with col_s2:
            sim_horas = st.number_input("Horas de folga", min_value=0.5, step=0.5, value=HORAS_POR_DIA, key="sim_horas")
        res_sim = simular_folga(
            df_ganhas,
            df_folgas,
            sim_data.strftime("%Y-%m-%d"),
            float(sim_horas),
            data_corte=DATA_CORTE_REGRA,
        )
        with col_s3:
            if res_sim["faltou"] > 0:
                st.error(f"Saldo insuficiente nessa data! Faltariam **{fmt_h(res_sim['faltou'])}**.")
            else:
                st.success(
                    f"Folga viável! Saldo restante após folga: **{fmt_h(res_sim['saldo_apos_total'])}** "
                    f"({fmt_dias(res_sim['saldo_apos_total'], HORAS_POR_DIA)})."
                )
            render_origin_chips(res_sim["origem"])

        st.divider()
        st.markdown("#### 📆 Fluxo Mensal (Últimos 12 Meses)")
        fig_mensal = build_monthly_chart(df_ganhas, df_folgas)
        if fig_mensal is not None:
            st.plotly_chart(fig_mensal, width="stretch")
        else:
            st.info("Sem dados suficientes para o gráfico mensal.")

    # --- TAB 4: CONFIGURAÇÕES ---
    with tab_cfg:
        st.markdown("#### ⚙️ Regras e Parâmetros do Sistema")
        with st.form("form_configs"):
            c_cfg1, c_cfg2 = st.columns(2)
            with c_cfg1:
                cfg_hd = st.number_input("Horas por dia útil", min_value=1.0, max_value=24.0, step=0.5, value=HORAS_POR_DIA)
                cfg_hf = st.number_input("Horas ganhas padrão (Feriado)", min_value=0.5, max_value=24.0, step=0.5, value=HORAS_PADRAO_FERIADO)
            with c_cfg2:
                cfg_corte = st.date_input(
                    "Data de corte (priorizar Tolerância após esta data)",
                    value=datetime.strptime(DATA_CORTE_REGRA, "%Y-%m-%d").date(),
                    format="DD/MM/YYYY",
                )
                cfg_val = st.number_input("Alerta de horas paradas (meses)", min_value=1, max_value=60, step=1, value=VALIDADE_MESES)

            if st.form_submit_button("💾 Salvar Configurações e Recalcular", type="primary"):
                salvar_configs(
                    {
                        "horas_por_dia": str(cfg_hd),
                        "horas_padrao_feriado": str(cfg_hf),
                        "data_corte_regra": cfg_corte.strftime("%Y-%m-%d"),
                        "validade_meses": str(int(cfg_val)),
                    },
                    DB_FILE,
                )
                _invalidar_cache()
                st.success("✅ Configurações salvas e histórico recalculado!")
                st.rerun()

except Exception as e:
    st.error(f"Erro ao carregar o dashboard: {e}")
