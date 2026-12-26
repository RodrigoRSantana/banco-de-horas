import html

import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from config import fmt_dias, fmt_h


def inject_custom_css() -> None:
    st.markdown(
        """
        <style>
        .stApp {
            background: radial-gradient(circle at 12% 8%, rgba(56, 189, 248, 0.08), transparent 32%),
                        radial-gradient(circle at 88% 12%, rgba(99, 102, 241, 0.09), transparent 34%),
                        #0B0F19;
        }
        .block-container {
            padding-top: 1.6rem;
            padding-bottom: 2.5rem;
            max-width: 1380px;
        }
        /* Hero Header */
        .hero-card {
            background: linear-gradient(135deg, rgba(19, 27, 46, 0.92), rgba(15, 23, 42, 0.88));
            border: 1px solid rgba(148, 163, 184, 0.18);
            border-radius: 18px;
            padding: 22px 26px;
            margin-bottom: 1.2rem;
            display: flex;
            justify-content: space-between;
            align-items: center;
            flex-wrap: wrap;
            gap: 16px;
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
        }
        .hero-title {
            font-size: 1.65rem;
            font-weight: 700;
            color: #F8FAFC;
            margin: 0;
            letter-spacing: -0.02em;
        }
        .hero-sub {
            color: #94A3B8;
            font-size: 0.92rem;
            margin-top: 4px;
        }
        .status-pill {
            padding: 8px 16px;
            border-radius: 999px;
            font-size: 0.85rem;
            font-weight: 600;
            letter-spacing: 0.01em;
            border: 1px solid transparent;
        }
        .pill-ok {
            background: rgba(16, 185, 129, 0.14);
            color: #34D399;
            border-color: rgba(52, 211, 153, 0.32);
        }
        .pill-warn {
            background: rgba(245, 158, 11, 0.14);
            color: #FBBF24;
            border-color: rgba(251, 191, 36, 0.32);
        }
        .pill-danger {
            background: rgba(239, 68, 68, 0.14);
            color: #F87171;
            border-color: rgba(248, 113, 113, 0.32);
        }
        /* KPI Cards */
        .kpi-grid {
            display: grid;
            grid-template-columns: repeat(5, minmax(0, 1fr));
            gap: 14px;
            margin-bottom: 1.35rem;
        }
        @media (max-width: 1100px) {
            .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        .kpi-card {
            background: rgba(19, 27, 46, 0.78);
            border: 1px solid rgba(148, 163, 184, 0.15);
            border-top: 3px solid var(--accent, #38BDF8);
            border-radius: 14px;
            padding: 16px 18px;
            transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
        }
        .kpi-card:hover {
            transform: translateY(-2px);
            border-color: rgba(148, 163, 184, 0.35);
            box-shadow: 0 10px 24px rgba(0, 0, 0, 0.25);
        }
        .kpi-label {
            font-size: 0.78rem;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            color: #94A3B8;
            font-weight: 600;
            margin-bottom: 6px;
        }
        .kpi-value {
            font-size: 1.65rem;
            font-weight: 700;
            color: #F8FAFC;
            line-height: 1.15;
        }
        .kpi-sub {
            font-size: 0.80rem;
            color: #64748B;
            margin-top: 6px;
        }
        /* Pill Tabs */
        .stTabs [data-baseweb="tab-list"] {
            gap: 8px;
            background: rgba(19, 27, 46, 0.65);
            padding: 6px;
            border-radius: 12px;
            border: 1px solid rgba(148, 163, 184, 0.12);
        }
        .stTabs [data-baseweb="tab"] {
            border-radius: 8px;
            padding: 8px 16px;
            font-weight: 600;
            color: #94A3B8;
        }
        .stTabs [aria-selected="true"] {
            background: linear-gradient(135deg, #0284C7, #4F46E5) !important;
            color: #FFFFFF !important;
        }
        /* Origin Chips */
        .chips-wrap {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            margin-top: 6px;
        }
        .origin-chip {
            background: rgba(56, 189, 248, 0.12);
            border: 1px solid rgba(56, 189, 248, 0.28);
            color: #BAE6FD;
            padding: 4px 10px;
            border-radius: 999px;
            font-size: 0.80rem;
            font-weight: 500;
        }
        .origin-chip-warn {
            background: rgba(239, 68, 68, 0.15);
            border-color: rgba(248, 113, 113, 0.35);
            color: #FCA5A5;
        }
        </style>
        """,
        unsafe_allow_html=True,
    )


def render_hero_header(
    saldo_total: float,
    horas_por_dia: float,
    total_antigas: float,
    validade_meses: int,
) -> None:
    if saldo_total <= 0:
        pill_cls = "pill-danger"
        pill_txt = "🚨 Sem saldo disponível"
    elif saldo_total < horas_por_dia:
        pill_cls = "pill-warn"
        pill_txt = f"⚠️ Saldo baixo ({fmt_h(saldo_total)})"
    elif total_antigas > 0:
        pill_cls = "pill-warn"
        pill_txt = f"⏳ {fmt_h(total_antigas)} com +{validade_meses} meses"
    else:
        pill_cls = "pill-ok"
        pill_txt = f"✅ Saldo saudável · {fmt_dias(saldo_total, horas_por_dia)}"

    st.markdown(
        f'<div class="hero-card">'
        f'<div><div class="hero-title">⚡ Banco de Horas</div>'
        f'<div class="hero-sub">Controle temporal FIFO, simulador de folgas e relatórios para o RH</div></div>'
        f'<div class="status-pill {pill_cls}">{pill_txt}</div>'
        f"</div>",
        unsafe_allow_html=True,
    )


def render_kpi_cards(
    total_ganhas: float,
    total_gozadas: float,
    saldo_tolerancia: float,
    saldo_feriado: float,
    saldo_total: float,
    horas_por_dia: float,
) -> None:
    pct_uso = round((total_gozadas / total_ganhas * 100), 1) if total_ganhas > 0 else 0.0
    pct_toler = round((saldo_tolerancia / saldo_total * 100), 0) if saldo_total > 0 else 0
    pct_feriado = round((saldo_feriado / saldo_total * 100), 0) if saldo_total > 0 else 0

    cards = [
        ("Total Ganhas", fmt_h(total_ganhas), "Histórico acumulado", "#10B981"),
        ("Total Gozadas", fmt_h(total_gozadas), f"{pct_uso}% das horas ganhas", "#F43F5E"),
        ("Tolerância (1º)", fmt_h(saldo_tolerancia), f"{int(pct_toler)}% do saldo atual", "#34D399"),
        ("Feriados (2º)", fmt_h(saldo_feriado), f"{int(pct_feriado)}% do saldo atual", "#38BDF8"),
        ("Disponível", fmt_dias(saldo_total, horas_por_dia), f"{fmt_h(saldo_total)} livres", "#818CF8"),
    ]
    cards_html = "".join(
        f'<div class="kpi-card" style="--accent: {cor};">'
        f'<div class="kpi-label">{label}</div>'
        f'<div class="kpi-value">{val}</div>'
        f'<div class="kpi-sub">{sub}</div>'
        f"</div>"
        for label, val, sub, cor in cards
    )
    st.markdown(f'<div class="kpi-grid">{cards_html}</div>', unsafe_allow_html=True)


def render_origin_chips(origem_str: str) -> None:
    if not origem_str:
        return
    partes = [p.strip() for p in origem_str.split(";") if p.strip()]
    chips = []
    for p in partes:
        cls = "origin-chip origin-chip-warn" if "Faltou" in p else "origin-chip"
        chips.append(f'<span class="{cls}">{html.escape(p)}</span>')
    st.markdown(f'<div class="chips-wrap">{"".join(chips)}</div>', unsafe_allow_html=True)


def build_monthly_chart(df_ganhas: pd.DataFrame, df_folgas: pd.DataFrame) -> go.Figure | None:
    if df_ganhas.empty and df_folgas.empty:
        return None

    mg = (
        df_ganhas.assign(mes=pd.to_datetime(df_ganhas["data"]).dt.to_period("M").astype(str))
        .groupby("mes")["horas_ganhas"]
        .sum()
        if not df_ganhas.empty
        else pd.Series(dtype=float)
    )
    mf = (
        df_folgas.assign(mes=pd.to_datetime(df_folgas["data_folga"]).dt.to_period("M").astype(str))
        .groupby("mes")["horas_usadas"]
        .sum()
        if not df_folgas.empty
        else pd.Series(dtype=float)
    )
    meses = sorted(set(mg.index).union(set(mf.index)))[-12:]
    ganhas_v = [float(mg.get(m, 0.0)) for m in meses]
    gozadas_v = [float(mf.get(m, 0.0)) for m in meses]
    saldo_mes = [g - f for g, f in zip(ganhas_v, gozadas_v)]

    fig = go.Figure()
    fig.add_trace(go.Bar(x=meses, y=ganhas_v, name="Ganhas", marker_color="#10B981"))
    fig.add_trace(go.Bar(x=meses, y=gozadas_v, name="Gozadas", marker_color="#F43F5E"))
    fig.add_trace(
        go.Scatter(
            x=meses,
            y=saldo_mes,
            name="Saldo do Mês",
            mode="lines+markers",
            line=dict(color="#38BDF8", width=2.5),
            marker=dict(size=6),
        )
    )
    fig.update_layout(
        barmode="group",
        template="plotly_dark",
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor="rgba(0,0,0,0)",
        hovermode="x unified",
        legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="right", x=1),
        margin=dict(l=10, r=10, t=30, b=10),
        yaxis_title="Horas",
    )
    return fig


def build_calendar_heatmap(df_ganhas: pd.DataFrame, df_folgas: pd.DataFrame, ano: int) -> go.Figure:
    datas = pd.date_range(f"{ano}-01-01", f"{ano}-12-31", freq="D")
    valores = pd.Series(0.0, index=datas)

    if not df_ganhas.empty:
        g = df_ganhas.assign(dt=pd.to_datetime(df_ganhas["data"])).groupby("dt")["horas_ganhas"].sum()
        valores = valores.add(g.reindex(datas, fill_value=0.0), fill_value=0.0)
    if not df_folgas.empty:
        f = df_folgas.assign(dt=pd.to_datetime(df_folgas["data_folga"])).groupby("dt")["horas_usadas"].sum()
        valores = valores.sub(f.reindex(datas, fill_value=0.0), fill_value=0.0)

    df_cal = pd.DataFrame({"data": datas, "saldo": valores.values})
    df_cal["semana"] = df_cal["data"].dt.isocalendar().week.astype(int)
    df_cal.loc[(df_cal["data"].dt.month == 1) & (df_cal["semana"] >= 52), "semana"] = 0
    df_cal.loc[(df_cal["data"].dt.month == 12) & (df_cal["semana"] == 1), "semana"] = 53
    df_cal["dia_sem"] = df_cal["data"].dt.dayofweek

    pivot_z = df_cal.pivot(index="dia_sem", columns="semana", values="saldo").fillna(0.0)
    pivot_txt = df_cal.assign(
        lbl=df_cal["data"].dt.strftime("%d/%m/%Y") + "<br>Movimento: " + df_cal["saldo"].map(lambda v: f"{v:+.1f}h")
    ).pivot(index="dia_sem", columns="semana", values="lbl").fillna("")

    dias_labels = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]
    fig = go.Figure(
        data=go.Heatmap(
            z=pivot_z.values,
            x=pivot_z.columns,
            y=[dias_labels[i] for i in pivot_z.index],
            text=pivot_txt.values,
            hoverinfo="text",
            colorscale=[
                [0.0, "#F43F5E"],
                [0.45, "#FB7185"],
                [0.5, "#1E293B"],
                [0.55, "#34D399"],
                [1.0, "#10B981"],
            ],
            zmid=0,
            xgap=3,
            ygap=3,
            showscale=False,
        )
    )
    fig.update_layout(
        template="plotly_dark",
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor="rgba(0,0,0,0)",
        height=230,
        margin=dict(l=10, r=10, t=10, b=10),
        xaxis=dict(showticklabels=False, showgrid=False, title=f"Semanas de {ano}"),
        yaxis=dict(autorange="reversed", showgrid=False),
    )
    return fig
