import os
import streamlit as st

# ==========================================
# CONSTANTES DE CONFIGURAÇÃO PADRÃO
# ==========================================
DB_FILE = "banco_horas.db"
EXCEL_ANTIGO = "Horas_Extras.xlsm"

DEFAULT_DATA_CORTE_REGRA = "2025-11-12"
DEFAULT_HORAS_POR_DIA = 8.0
DEFAULT_HORAS_FERIADO = 6.0
DEFAULT_VALIDADE_MESES = 12


def fmt_h(horas: float) -> str:
    """Formata horas removendo '.0' quando inteiro."""
    horas = round(float(horas), 2)
    return f"{int(horas)}h" if horas % 1 == 0 else f"{horas:g}h"


def fmt_dias(horas: float, horas_por_dia: float = DEFAULT_HORAS_POR_DIA) -> str:
    """Converte total de horas em dias úteis e horas restantes."""
    if horas_por_dia <= 0:
        return fmt_h(horas)
    sinal = "-" if horas < 0 else ""
    abs_h = abs(float(horas))
    dias = int(abs_h // horas_por_dia)
    resto = round(abs_h % horas_por_dia, 2)
    if dias == 0:
        return f"{sinal}{fmt_h(resto)}"
    if resto == 0:
        return f"{sinal}{dias} dia{'s' if dias > 1 else ''}"
    return f"{sinal}{dias} dia{'s' if dias > 1 else ''} e {fmt_h(resto)}"


def get_app_password() -> str | None:
    """Lê a senha configurada em st.secrets sem quebrar se o arquivo não existir."""
    secrets_path = os.path.join(".streamlit", "secrets.toml")
    if not os.path.exists(secrets_path):
        return None
    try:
        return str(st.secrets["APP_PASSWORD"])
    except Exception:
        return None
