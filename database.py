from contextlib import contextmanager
import os
import shutil
import sqlite3
import tempfile
from typing import Iterator

import pandas as pd

from config import (
    DB_FILE,
    DEFAULT_DATA_CORTE_REGRA,
    DEFAULT_HORAS_FERIADO,
    DEFAULT_HORAS_POR_DIA,
    DEFAULT_VALIDADE_MESES,
    EXCEL_ANTIGO,
)
from engine import recalcular_banco


DEFAULT_CONFIGS = {
    "horas_por_dia": str(DEFAULT_HORAS_POR_DIA),
    "data_corte_regra": DEFAULT_DATA_CORTE_REGRA,
    "horas_padrao_feriado": str(DEFAULT_HORAS_FERIADO),
    "validade_meses": str(DEFAULT_VALIDADE_MESES),
}


@contextmanager
def get_db(db_path: str = DB_FILE) -> Iterator[sqlite3.Connection]:
    """Abre conexão SQLite em modo DELETE (seguro para pastas sincronizadas como OneDrive)."""
    conn = sqlite3.connect(db_path)
    conn.execute("PRAGMA journal_mode=DELETE")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _criar_tabelas(cursor: sqlite3.Cursor) -> None:
    cursor.execute(
        """CREATE TABLE IF NOT EXISTS ganhas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            data TEXT,
            tipo TEXT,
            horas_trabalhadas REAL,
            horas_ganhas REAL,
            saldo_restante REAL,
            observacao TEXT DEFAULT ''
        )"""
    )
    cursor.execute(
        """CREATE TABLE IF NOT EXISTS folgas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            data_folga TEXT,
            horas_usadas REAL,
            origem TEXT,
            observacao TEXT DEFAULT ''
        )"""
    )
    cursor.execute(
        """CREATE TABLE IF NOT EXISTS configuracoes (
            chave TEXT PRIMARY KEY,
            valor TEXT NOT NULL
        )"""
    )


def _garantir_configs_padrao(cursor: sqlite3.Cursor) -> None:
    for chave, valor in DEFAULT_CONFIGS.items():
        cursor.execute(
            "INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES (?, ?)",
            (chave, valor),
        )


def inicializar_banco(db_path: str = DB_FILE, excel_path: str = EXCEL_ANTIGO) -> None:
    """Cria o banco na primeira execução e importa o Excel legado se existir."""
    if os.path.exists(db_path):
        migrar_banco(db_path)
        return

    with get_db(db_path) as conn:
        cursor = conn.cursor()
        _criar_tabelas(cursor)
        _garantir_configs_padrao(cursor)

        if os.path.exists(excel_path):
            df_g = pd.read_excel(excel_path, sheet_name="Folha1", usecols="A:E", skiprows=3)
            df_g.columns = ["data", "tipo", "horas_trabalhadas", "horas_ganhas", "saldo_restante"]
            df_g["data"] = pd.to_datetime(df_g["data"], errors="coerce")
            df_g = df_g.dropna(subset=["data"])
            df_g["data"] = df_g["data"].dt.strftime("%Y-%m-%d")
            df_g["observacao"] = ""
            df_g.to_sql("ganhas", conn, if_exists="append", index=False)

            df_f = pd.read_excel(excel_path, sheet_name="Folha1", usecols="H:J", skiprows=3)
            df_f.columns = ["data_folga", "horas_usadas", "origem"]
            df_f["data_folga"] = pd.to_datetime(df_f["data_folga"], errors="coerce")
            df_f = df_f.dropna(subset=["data_folga"])
            df_f["data_folga"] = df_f["data_folga"].dt.strftime("%Y-%m-%d")
            df_f["observacao"] = ""
            df_f.to_sql("folgas", conn, if_exists="append", index=False)


def migrar_banco(db_path: str = DB_FILE) -> None:
    """Garante colunas e tabelas mais recentes sem perder dados existentes."""
    with get_db(db_path) as conn:
        cursor = conn.cursor()
        _criar_tabelas(cursor)
        for tabela in ("ganhas", "folgas"):
            cursor.execute(f"PRAGMA table_info({tabela})")
            colunas = [row[1] for row in cursor.fetchall()]
            if "observacao" not in colunas:
                cursor.execute(f"ALTER TABLE {tabela} ADD COLUMN observacao TEXT DEFAULT ''")
        _garantir_configs_padrao(cursor)


def carregar_configs(db_path: str = DB_FILE) -> dict[str, str]:
    with get_db(db_path) as conn:
        rows = conn.execute("SELECT chave, valor FROM configuracoes").fetchall()
    configs = dict(DEFAULT_CONFIGS)
    for k, v in rows:
        configs[k] = v
    return configs


def salvar_configs(configs: dict[str, str], db_path: str = DB_FILE) -> None:
    with get_db(db_path) as conn:
        for chave, valor in configs.items():
            conn.execute(
                "INSERT INTO configuracoes (chave, valor) VALUES (?, ?) "
                "ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor",
                (chave, str(valor)),
            )
        recalcular_banco(conn, data_corte=configs.get("data_corte_regra", DEFAULT_DATA_CORTE_REGRA))


def carregar_tabelas(db_path: str = DB_FILE) -> tuple[pd.DataFrame, pd.DataFrame]:
    with get_db(db_path) as conn:
        df_ganhas = pd.read_sql("SELECT * FROM ganhas", conn)
        df_folgas = pd.read_sql("SELECT * FROM folgas", conn)
    return df_ganhas, df_folgas


def adicionar_ganha(
    data_str: str,
    tipo: str,
    horas_trabalhadas: float,
    horas_ganhas: float,
    observacao: str = "",
    db_path: str = DB_FILE,
) -> None:
    configs = carregar_configs(db_path)
    with get_db(db_path) as conn:
        conn.execute(
            "INSERT INTO ganhas (data, tipo, horas_trabalhadas, horas_ganhas, saldo_restante, observacao) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (data_str, tipo, horas_trabalhadas, horas_ganhas, horas_ganhas, observacao),
        )
        recalcular_banco(conn, data_corte=configs["data_corte_regra"])


def atualizar_ganha(
    reg_id: int,
    data_str: str,
    tipo: str,
    horas_trabalhadas: float,
    horas_ganhas: float,
    observacao: str = "",
    db_path: str = DB_FILE,
) -> None:
    configs = carregar_configs(db_path)
    with get_db(db_path) as conn:
        conn.execute(
            "UPDATE ganhas SET data=?, tipo=?, horas_trabalhadas=?, horas_ganhas=?, observacao=? WHERE id=?",
            (data_str, tipo, horas_trabalhadas, horas_ganhas, observacao, reg_id),
        )
        recalcular_banco(conn, data_corte=configs["data_corte_regra"])


def excluir_registro(tabela: str, reg_id: int, db_path: str = DB_FILE) -> None:
    if tabela not in ("ganhas", "folgas"):
        raise ValueError(f"Tabela inválida: {tabela}")
    configs = carregar_configs(db_path)
    with get_db(db_path) as conn:
        conn.execute(f"DELETE FROM {tabela} WHERE id = ?", (reg_id,))
        recalcular_banco(conn, data_corte=configs["data_corte_regra"])


def adicionar_folga(
    data_folga_str: str,
    horas_usadas: float,
    observacao: str = "",
    db_path: str = DB_FILE,
) -> None:
    configs = carregar_configs(db_path)
    with get_db(db_path) as conn:
        conn.execute(
            "INSERT INTO folgas (data_folga, horas_usadas, origem, observacao) VALUES (?, ?, '', ?)",
            (data_folga_str, horas_usadas, observacao),
        )
        recalcular_banco(conn, data_corte=configs["data_corte_regra"])


def atualizar_folga(
    reg_id: int,
    data_folga_str: str,
    horas_usadas: float,
    observacao: str = "",
    db_path: str = DB_FILE,
) -> None:
    configs = carregar_configs(db_path)
    with get_db(db_path) as conn:
        conn.execute(
            "UPDATE folgas SET data_folga=?, horas_usadas=?, observacao=? WHERE id=?",
            (data_folga_str, horas_usadas, observacao, reg_id),
        )
        recalcular_banco(conn, data_corte=configs["data_corte_regra"])


def recalcular_tudo(db_path: str = DB_FILE) -> None:
    configs = carregar_configs(db_path)
    with get_db(db_path) as conn:
        recalcular_banco(conn, data_corte=configs["data_corte_regra"])


def gerar_backup_bytes(db_path: str = DB_FILE) -> bytes:
    with open(db_path, "rb") as f:
        return f.read()


def restaurar_backup(db_bytes: bytes, db_path: str = DB_FILE) -> None:
    """Valida e restaura um arquivo .db enviado pelo usuário."""
    if not db_bytes.startswith(b"SQLite format 3\x00"):
        raise ValueError("O arquivo enviado não é um banco SQLite válido.")

    with tempfile.NamedTemporaryFile(delete=False, suffix=".db") as tmp:
        tmp.write(db_bytes)
        tmp_path = tmp.name

    try:
        conn = sqlite3.connect(tmp_path)
        try:
            tabelas = {
                row[0]
                for row in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                ).fetchall()
            }
        finally:
            conn.close()

        if not {"ganhas", "folgas"}.issubset(tabelas):
            raise ValueError("O banco enviado não contém as tabelas 'ganhas' e 'folgas'.")

        shutil.copyfile(tmp_path, db_path)
        migrar_banco(db_path)
        recalcular_tudo(db_path)
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
