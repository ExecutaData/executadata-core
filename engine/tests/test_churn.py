from pathlib import Path
import sys

CURRENT_DIR = Path(__file__).resolve().parent
ROOT_DIR = next((p for p in [CURRENT_DIR, *CURRENT_DIR.parents] if (p / "engine" / "src").is_dir()), CURRENT_DIR.parent)
SRC_DIR = ROOT_DIR / "engine" / "src"

for p in (str(ROOT_DIR), str(SRC_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from churn_detector import analisar_churn, ler_csv_tolerante


def test_protege_margem_minima_quando_custo_e_alto():
    registros = [
        {
            "id_pedido": "P1",
            "data_compra": "2026-01-01",
            "cliente_nome": "Cliente Margem Baixa",
            "produto": "Produto Apertado",
            "quantidade": 1,
            "preco_unitario": 100.0,
            "custo_unitario": 78.0,
        },
        {
            "id_pedido": "P2",
            "data_compra": "2026-03-01",
            "cliente_nome": "Cliente Recente",
            "produto": "Produto Apertado",
            "quantidade": 1,
            "preco_unitario": 100.0,
            "custo_unitario": 78.0,
        },
    ]

    resultado = analisar_churn(registros, dias_inatividade=30, margem_minima=0.20)
    assert resultado["total_clientes_risco"] == 1
    acao = resultado["acoes"][0]
    assert acao["margem_final_pct"] >= 20.0
    assert acao["desconto_sugerido_pct"] == 0


def test_leitor_tolerante_ponto_e_virgula_e_moeda_brl():
    csv_br = (
        "ID_Venda;Data;Cliente;Telefone;Item;Qtde;Valor_Unitario\n"
        "101;10/01/2026;Mariana Silva;(91) 98888-7777;Kit Premium;2;R$ 1.250,50\n"
        "102;15/03/2026;Carlos Souza;(91) 97777-6666;Kit Basico;1;R$ 300,00\n"
    ).encode("utf-8")

    registros = ler_csv_tolerante(csv_br)
    resultado = analisar_churn(registros, dias_inatividade=30, margem_minima=0.20)

    assert resultado["total_clientes_risco"] == 1
    acao = resultado["acoes"][0]
    assert acao["cliente_nome"] == "Mariana Silva"
    assert acao["cliente_telefone"] == "91988887777"
    assert acao["preco_original"] == 1250.50
    assert acao["valor_historico"] == 2501.00
    assert acao["whatsapp_url"].startswith("https://wa.me/5591988887777")


def test_priorizacao_rfm_coloca_cliente_mais_valioso_no_topo():
    registros = [
        {"id_pedido": "1", "data_compra": "2026-01-01", "cliente_nome": "Cliente A", "produto": "Item X", "quantidade": 1, "preco_unitario": 50.0},
        {"id_pedido": "2", "data_compra": "2025-12-10", "cliente_nome": "Cliente B", "produto": "Item Y", "quantidade": 2, "preco_unitario": 400.0},
        {"id_pedido": "3", "data_compra": "2026-01-05", "cliente_nome": "Cliente B", "produto": "Item Y", "quantidade": 2, "preco_unitario": 400.0},
        {"id_pedido": "4", "data_compra": "2026-01-12", "cliente_nome": "Cliente B", "produto": "Item Y", "quantidade": 2, "preco_unitario": 400.0},
        {"id_pedido": "5", "data_compra": "2026-03-10", "cliente_nome": "Cliente Ativo", "produto": "Item X", "quantidade": 1, "preco_unitario": 50.0},
    ]

    resultado = analisar_churn(registros, dias_inatividade=30)
    assert [a["cliente_nome"] for a in resultado["acoes"]] == ["Cliente B", "Cliente A"]
    assert resultado["acoes"][0]["score_rfm"] > resultado["acoes"][1]["score_rfm"]
