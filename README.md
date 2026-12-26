# ⚡ Sistema de Gestão de Banco de Horas

Aplicativo web construído em **Python** e **Streamlit** para substituir planilhas de controle de horas extras, com motor temporal FIFO, simulador de folgas e exportação formatada para o RH.

## 🚀 Funcionalidades
- **Banco de Dados SQLite** (`journal_mode=DELETE` para segurança em pastas sincronizadas como OneDrive).
- **Motor de Recálculo Temporal (FIFO)**: Impede o desconto incorreto de horas lançadas no futuro e prioriza Tolerâncias após a data de corte configurada.
- **Edição e Exclusão Direta na Tabela**: Selecione qualquer linha do histórico para editar ou excluir via modal.
- **Simulador de Folgas**: Simule uma folga futura para visualizar de quais dias as horas serão descontadas e o saldo restante.
- **Alertas Inteligentes**: Avisos de saldo baixo, saldo insuficiente no histórico e horas antigas paradas.
- **Relatório Excel (RH) em 3 Abas**: `Resumo`, `Feriados e Tolerâncias` e `Dias Gozados` com formatação e filtros automáticos.
- **Backup e Restauração**: Download e restauração validada do banco `.db` direto pela interface.
- **Configurações Persistentes**: Ajuste horas por dia útil, horas padrão de feriado, data de corte e prazo de alerta pela aba **Configurações**.

## 🧱 Estrutura do Projeto
- `app.py` — Interface Streamlit, autenticação e modais.
- `config.py` — Constantes padrão, formatação e leitura segura de `secrets.toml`.
- `database.py` — Conexão SQLite, migrações, CRUD e backup/restauração.
- `engine.py` — Motor FIFO, simulador de folgas, evolução diária e análise de vencimento.
- `export.py` — Geração do relatório Excel estilizado com `openpyxl`.
- `tests/test_engine.py` — Testes automatizados com `pytest`.

## 🛠️ Como rodar localmente
1. Crie o ambiente virtual: `python -m venv venv`
2. Ative o ambiente: `venv\Scripts\activate`
3. Instale as dependências: `pip install -r requirements.txt`
4. Renomeie `.streamlit/secrets.toml.example` para `.streamlit/secrets.toml` e defina `APP_PASSWORD`.
5. Rode o aplicativo: `streamlit run app.py`
6. Para rodar os testes: `pytest -v`
