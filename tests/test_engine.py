from datetime import date
import io
import os
import sqlite3
import tempfile

import openpyxl
import pandas as pd
import pytest

from database import (
    adicionar_folga,
    adicionar_ganha,
    carregar_tabelas,
    inicializar_banco,
    restaurar_backup,
)
from engine import (
    analisar_vencimento,
    calcular_evolucao_diaria,
    recalcular_banco,
    simular_folga,
)
from export import gerar_excel_bytes


@pytest.fixture
def temp_db():
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    os.remove(path)  # inicializar_banco cria do zero se não existir
    inicializar_banco(db_path=path, excel_path="__inexistente__.xlsm")
    yield path
    if os.path.exists(path):
        os.remove(path)


def test_fifo_antes_e_depois_data_corte(temp_db):
    # Antes da data de corte (2025-11-12): consome estritamente por ordem cronológica
    adicionar_ganha("2025-10-01", "Feriado", 8.0, 6.0, "Feriado out", db_path=temp_db)
    adicionar_ganha("2025-10-10", "Tolerância", 8.0, 8.0, "Toler out", db_path=temp_db)
    adicionar_folga("2025-10-20", 6.0, "Folga antes corte", db_path=temp_db)

    df_g, df_f = carregar_tabelas(temp_db)
    assert df_g.loc[df_g["data"] == "2025-10-01", "saldo_restante"].iloc[0] == 0.0
    assert df_g.loc[df_g["data"] == "2025-10-10", "saldo_restante"].iloc[0] == 8.0
    assert "01/10/2025" in df_f.iloc[0]["origem"]

    # Depois da data de corte: deve priorizar Tolerância antes de Feriado
    adicionar_ganha("2025-11-15", "Feriado", 8.0, 6.0, "Feriado nov", db_path=temp_db)
    adicionar_folga("2025-12-01", 8.0, "Folga pos corte", db_path=temp_db)

    df_g, df_f = carregar_tabelas(temp_db)
    assert df_g.loc[df_g["data"] == "2025-10-10", "saldo_restante"].iloc[0] == 0.0
    assert df_g.loc[df_g["data"] == "2025-11-15", "saldo_restante"].iloc[0] == 6.0
    assert "10/10/2025" in df_f.loc[df_f["data_folga"] == "2025-12-01", "origem"].iloc[0]


def test_desempate_fifo_mesma_data(temp_db):
    adicionar_ganha("2026-01-10", "Feriado", 8.0, 6.0, "Primeiro", db_path=temp_db)
    adicionar_ganha("2026-01-10", "Feriado", 4.0, 3.0, "Segundo", db_path=temp_db)
    adicionar_folga("2026-01-15", 6.0, "Consome primeiro", db_path=temp_db)

    df_g, _ = carregar_tabelas(temp_db)
    df_g = df_g.sort_values("id")
    assert df_g.iloc[0]["saldo_restante"] == 0.0
    assert df_g.iloc[1]["saldo_restante"] == 3.0


def test_nao_consome_horas_no_futuro(temp_db):
    adicionar_ganha("2026-05-01", "Feriado", 8.0, 6.0, "Futuro", db_path=temp_db)
    adicionar_folga("2026-04-01", 6.0, "Folga antes do ganho", db_path=temp_db)

    df_g, df_f = carregar_tabelas(temp_db)
    assert df_g.iloc[0]["saldo_restante"] == 6.0
    assert "Faltou 6h" in df_f.iloc[0]["origem"]


def test_simular_folga_sem_mutar_banco(temp_db):
    adicionar_ganha("2026-01-01", "Tolerância", 8.0, 8.0, "", db_path=temp_db)
    adicionar_ganha("2026-02-01", "Feriado", 8.0, 6.0, "", db_path=temp_db)
    df_g, df_f = carregar_tabelas(temp_db)

    res = simular_folga(df_g, df_f, "2026-03-01", 8.0)
    assert res["faltou"] == 0.0
    assert res["saldo_apos_total"] == 6.0
    assert res["saldo_apos_toler"] == 0.0
    assert res["saldo_apos_feriado"] == 6.0
    assert "01/01/2026" in res["origem"]


def test_evolucao_diaria_inclui_datas_futuras():
    df_g = pd.DataFrame([{"data": "2026-01-01", "horas_ganhas": 6.0}])
    df_f = pd.DataFrame([{"data_folga": "2026-06-01", "horas_usadas": 4.0}])
    df_ev = calcular_evolucao_diaria(df_g, df_f, hoje=date(2026, 3, 1))
    assert df_ev["data"].max() == pd.Timestamp("2026-06-01")
    assert df_ev.iloc[-1]["Saldo Disponível"] == 2.0


def test_analisar_vencimento():
    df_g = pd.DataFrame(
        [
            {"data": "2024-01-01", "saldo_restante": 6.0},
            {"data": "2026-10-01", "saldo_restante": 8.0},
        ]
    )
    df_antigas, total = analisar_vencimento(df_g, validade_meses=12, hoje=date(2026, 12, 1))
    assert len(df_antigas) == 1
    assert total == 6.0


def test_gerar_excel_bytes_com_tres_abas(temp_db):
    adicionar_ganha("2026-01-01", "Feriado", 8.0, 6.0, "Ano Novo", db_path=temp_db)
    raw = gerar_excel_bytes(temp_db, horas_por_dia=8.0)
    wb = openpyxl.load_workbook(io.BytesIO(raw))
    assert wb.sheetnames == ["Resumo", "Feriados e Tolerâncias", "Dias Gozados"]


def test_restaurar_backup_rejeita_arquivo_invalido(temp_db):
    with pytest.raises(ValueError):
        restaurar_backup(b"nao e um sqlite", db_path=temp_db)
