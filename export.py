from datetime import datetime
import io

import pandas as pd
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from config import DEFAULT_HORAS_POR_DIA, fmt_dias, fmt_h
from database import carregar_tabelas


def _estilizar_planilha(ws, colunas_horas: tuple[int, ...] = ()) -> None:
    """Aplica cabeçalho estilizado, freeze panes, filtro automático e largura de colunas."""
    header_fill = PatternFill(start_color="1F4E78", end_color="1F4E78", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=11)
    header_align = Alignment(horizontal="center", vertical="center")

    for cell in ws[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = header_align

    ws.freeze_panes = "A2"
    if ws.max_row >= 1 and ws.max_column >= 1:
        ws.auto_filter.ref = f"A1:{get_column_letter(ws.max_column)}{ws.max_row}"

    for row in ws.iter_rows(min_row=2):
        for idx, cell in enumerate(row, start=1):
            if idx in colunas_horas and isinstance(cell.value, (int, float)):
                cell.number_format = '0.0"h"'
                cell.alignment = Alignment(horizontal="right")

    for col in ws.columns:
        max_len = max((len(str(c.value or "")) for c in col), default=10)
        ws.column_dimensions[get_column_letter(col[0].column)].width = min(max(max_len + 4, 12), 55)


def gerar_excel_bytes(
    db_path: str,
    horas_por_dia: float = DEFAULT_HORAS_POR_DIA,
) -> bytes:
    """Gera relatório Excel formatado com Resumo, Entradas e Saídas para o RH."""
    df_ganhas, df_folgas = carregar_tabelas(db_path)

    total_gozadas = float(df_folgas["horas_usadas"].sum()) if not df_folgas.empty else 0.0
    total_restante = float(df_ganhas["saldo_restante"].sum()) if not df_ganhas.empty else 0.0
    total_ganhas = total_gozadas + total_restante

    saldo_toler = (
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

    df_resumo = pd.DataFrame(
        [
            {"Indicador": "Data de Emissão", "Valor": datetime.now().strftime("%d/%m/%Y %H:%M")},
            {"Indicador": "Total de Horas Ganhas", "Valor": fmt_h(total_ganhas)},
            {"Indicador": "Total de Horas Gozadas", "Valor": fmt_h(total_gozadas)},
            {"Indicador": "Saldo Disponível (Horas)", "Valor": fmt_h(total_restante)},
            {
                "Indicador": "Saldo Disponível (Dias)",
                "Valor": fmt_dias(total_restante, horas_por_dia),
            },
            {"Indicador": "Saldo de Tolerância (1º a gastar)", "Valor": fmt_h(saldo_toler)},
            {"Indicador": "Saldo de Feriados (2º a gastar)", "Valor": fmt_h(saldo_feriado)},
        ]
    )

    if not df_ganhas.empty:
        df_g = df_ganhas.sort_values(by=["data", "id"], ascending=[True, True]).copy()
        df_g["data"] = pd.to_datetime(df_g["data"]).dt.strftime("%d/%m/%Y")
        df_g = df_g[["data", "tipo", "horas_trabalhadas", "horas_ganhas", "saldo_restante", "observacao"]]
    else:
        df_g = pd.DataFrame(columns=["data", "tipo", "horas_trabalhadas", "horas_ganhas", "saldo_restante", "observacao"])
    df_g.columns = ["Data", "Tipo", "Horas Trabalhadas", "Horas Ganhas", "Saldo Restante", "Observação"]

    if not df_folgas.empty:
        df_f = df_folgas.sort_values(by=["data_folga", "id"], ascending=[True, True]).copy()
        df_f["data_folga"] = pd.to_datetime(df_f["data_folga"]).dt.strftime("%d/%m/%Y")
        df_f = df_f[["data_folga", "horas_usadas", "origem", "observacao"]]
    else:
        df_f = pd.DataFrame(columns=["data_folga", "horas_usadas", "origem", "observacao"])
    df_f.columns = ["Data da Folga", "Horas da Folga", "Origem (FIFO)", "Observação"]

    output = io.BytesIO()
    with pd.ExcelWriter(output, engine="openpyxl") as writer:
        df_resumo.to_excel(writer, sheet_name="Resumo", index=False)
        df_g.to_excel(writer, sheet_name="Feriados e Tolerâncias", index=False)
        df_f.to_excel(writer, sheet_name="Dias Gozados", index=False)

        _estilizar_planilha(writer.sheets["Resumo"])
        _estilizar_planilha(writer.sheets["Feriados e Tolerâncias"], colunas_horas=(3, 4, 5))
        _estilizar_planilha(writer.sheets["Dias Gozados"], colunas_horas=(2,))

    return output.getvalue()
