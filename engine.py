from datetime import date, datetime
import sqlite3

import pandas as pd

from config import DEFAULT_DATA_CORTE_REGRA, fmt_h


def _consumir_saldos(
    saldos: list[dict],
    f_data: str,
    horas_nec: float,
    filtro_tipo: str | None = None,
) -> tuple[float, str]:
    """Consome horas em ordem FIFO respeitando a data da folga e filtro opcional de tipo."""
    origem = ""
    for item in saldos:
        if horas_nec <= 0:
            break
        tipo_upper = str(item["tipo"]).upper()
        if filtro_tipo == "TOLER" and "TOLER" not in tipo_upper:
            continue
        if filtro_tipo == "FERIADO" and "TOLER" in tipo_upper:
            continue
        if item["saldo"] > 0 and item["data"] <= f_data:
            desc = round(min(horas_nec, item["saldo"]), 4)
            item["saldo"] = round(item["saldo"] - desc, 4)
            horas_nec = round(horas_nec - desc, 4)
            data_str = datetime.strptime(item["data"], "%Y-%m-%d").strftime("%d/%m/%Y")
            origem += f"{fmt_h(desc)} ({data_str}); "
    return horas_nec, origem


def calcular_saldos_e_origens(
    saldos: list[dict],
    folgas: list[tuple[int, str, float]],
    data_corte: str = DEFAULT_DATA_CORTE_REGRA,
) -> tuple[list[dict], list[tuple[str, int, float]]]:
    """Executa o motor temporal FIFO em memória e retorna saldos finais e origens das folgas."""
    updates_folgas: list[tuple[str, int, float]] = []

    for f_id, f_data, f_horas in folgas:
        horas_nec = float(f_horas)
        origem_total = ""

        if f_data <= data_corte:
            horas_nec, orig = _consumir_saldos(saldos, f_data, horas_nec)
            origem_total += orig
        else:
            horas_nec, orig = _consumir_saldos(saldos, f_data, horas_nec, filtro_tipo="TOLER")
            origem_total += orig
            horas_nec, orig = _consumir_saldos(saldos, f_data, horas_nec, filtro_tipo="FERIADO")
            origem_total += orig

        if horas_nec > 0:
            origem_total += f"[⚠️ Faltou {fmt_h(horas_nec)} no saldo]"

        updates_folgas.append((origem_total, f_id, horas_nec))

    return saldos, updates_folgas


def recalcular_banco(
    conn: sqlite3.Connection,
    data_corte: str = DEFAULT_DATA_CORTE_REGRA,
) -> None:
    """Recalcula saldo_restante em `ganhas` e `origem` em `folgas` no SQLite."""
    cursor = conn.cursor()
    cursor.execute("UPDATE ganhas SET saldo_restante = horas_ganhas")
    cursor.execute("SELECT id, data, tipo, saldo_restante FROM ganhas ORDER BY data ASC, id ASC")
    saldos = [
        {"id": r[0], "data": r[1], "tipo": r[2], "saldo": float(r[3])}
        for r in cursor.fetchall()
    ]

    cursor.execute("SELECT id, data_folga, horas_usadas FROM folgas ORDER BY data_folga ASC, id ASC")
    folgas = [(r[0], r[1], float(r[2])) for r in cursor.fetchall()]

    saldos_finais, updates_folgas = calcular_saldos_e_origens(saldos, folgas, data_corte=data_corte)

    for item in saldos_finais:
        cursor.execute(
            "UPDATE ganhas SET saldo_restante = ? WHERE id = ?",
            (item["saldo"], item["id"]),
        )
    for orig, fid, _ in updates_folgas:
        cursor.execute("UPDATE folgas SET origem = ? WHERE id = ?", (orig, fid))


def simular_folga(
    df_ganhas: pd.DataFrame,
    df_folgas: pd.DataFrame,
    data_folga_str: str,
    horas_desejadas: float,
    data_corte: str = DEFAULT_DATA_CORTE_REGRA,
) -> dict:
    """Simula o impacto de uma nova folga sem alterar o banco de dados."""
    if df_ganhas.empty:
        return {
            "origem": f"[⚠️ Faltou {fmt_h(horas_desejadas)} no saldo]",
            "faltou": float(horas_desejadas),
            "saldo_apos_total": 0.0,
            "saldo_apos_toler": 0.0,
            "saldo_apos_feriado": 0.0,
        }

    df_g = df_ganhas.sort_values(by=["data", "id"], ascending=[True, True])
    saldos = [
        {
            "id": int(r["id"]),
            "data": str(r["data"]),
            "tipo": str(r["tipo"]),
            "saldo": float(r["horas_ganhas"]),
        }
        for _, r in df_g.iterrows()
    ]

    folgas_list = []
    if not df_folgas.empty:
        for _, r in df_folgas.iterrows():
            folgas_list.append((int(r["id"]), str(r["data_folga"]), float(r["horas_usadas"])))
    sim_id = -1
    folgas_list.append((sim_id, data_folga_str, float(horas_desejadas)))
    folgas_list.sort(key=lambda x: (x[1], x[0] if x[0] > 0 else float("inf")))

    saldos_finais, updates = calcular_saldos_e_origens(saldos, folgas_list, data_corte=data_corte)
    orig_sim, _, faltou = next(u for u in updates if u[1] == sim_id)

    saldo_toler = sum(s["saldo"] for s in saldos_finais if "TOLER" in s["tipo"].upper())
    saldo_feriado = sum(s["saldo"] for s in saldos_finais if "TOLER" not in s["tipo"].upper())

    return {
        "origem": orig_sim,
        "faltou": faltou,
        "saldo_apos_total": round(saldo_toler + saldo_feriado, 2),
        "saldo_apos_toler": round(saldo_toler, 2),
        "saldo_apos_feriado": round(saldo_feriado, 2),
    }


def calcular_evolucao_diaria(
    df_ganhas: pd.DataFrame,
    df_folgas: pd.DataFrame,
    hoje: date | None = None,
) -> pd.DataFrame:
    """Calcula a série diária acumulada de horas ganhas, gozadas e saldo disponível (incluindo futuro)."""
    if df_ganhas.empty and df_folgas.empty:
        return pd.DataFrame(
            columns=["data", "Saldo Disponível", "Horas Ganhas (acum.)", "Horas Gozadas (acum.)"]
        )

    datas_min = []
    datas_max = [pd.Timestamp(hoje or date.today())]

    if not df_ganhas.empty:
        g_dates = pd.to_datetime(df_ganhas["data"])
        datas_min.append(g_dates.min())
        datas_max.append(g_dates.max())
        df_ev_g = (
            df_ganhas.assign(data=g_dates)
            .groupby("data")["horas_ganhas"]
            .sum()
        )
    else:
        df_ev_g = pd.Series(dtype=float)

    if not df_folgas.empty:
        f_dates = pd.to_datetime(df_folgas["data_folga"])
        datas_min.append(f_dates.min())
        datas_max.append(f_dates.max())
        df_ev_f = (
            df_folgas.assign(data=f_dates)
            .groupby("data")["horas_usadas"]
            .sum()
        )
    else:
        df_ev_f = pd.Series(dtype=float)

    todas_datas = pd.date_range(min(datas_min), max(datas_max), freq="D")
    ganhas_diario = df_ev_g.reindex(todas_datas, fill_value=0.0)
    folgas_diario = df_ev_f.reindex(todas_datas, fill_value=0.0)

    return pd.DataFrame(
        {
            "data": todas_datas,
            "Saldo Disponível": (ganhas_diario.values - folgas_diario.values).cumsum(),
            "Horas Ganhas (acum.)": ganhas_diario.values.cumsum(),
            "Horas Gozadas (acum.)": folgas_diario.values.cumsum(),
        }
    )


def analisar_vencimento(
    df_ganhas: pd.DataFrame,
    validade_meses: int = 12,
    hoje: date | None = None,
) -> tuple[pd.DataFrame, float]:
    """Identifica entradas com saldo positivo mais antigas que `validade_meses`."""
    if df_ganhas.empty or validade_meses <= 0:
        return pd.DataFrame(), 0.0

    ref_date = pd.Timestamp(hoje or date.today())
    limite = ref_date - pd.DateOffset(months=validade_meses)

    df_pos = df_ganhas[df_ganhas["saldo_restante"] > 0].copy()
    if df_pos.empty:
        return pd.DataFrame(), 0.0

    df_pos["data_dt"] = pd.to_datetime(df_pos["data"])
    df_antigas = df_pos[df_pos["data_dt"] <= limite].sort_values("data_dt")
    total_antigas = float(df_antigas["saldo_restante"].sum()) if not df_antigas.empty else 0.0
    return df_antigas, round(total_antigas, 2)
