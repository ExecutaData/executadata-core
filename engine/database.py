from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
DB_DIR = ROOT_DIR / "data"
DB_PATH = DB_DIR / "executadata.db"

STATUS_PERMITIDOS = {"pendente", "aprovada", "convertida", "descartada"}


def get_connection() -> sqlite3.Connection:
    DB_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    with get_connection() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS lotes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                arquivo_nome TEXT NOT NULL,
                data_referencia TEXT,
                dias_inatividade INTEGER NOT NULL,
                margem_minima REAL NOT NULL,
                total_clientes_risco INTEGER NOT NULL,
                valor_total_recuperavel REAL NOT NULL,
                colunas_json TEXT,
                criado_em TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS acoes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lote_id INTEGER NOT NULL,
                cliente_nome TEXT NOT NULL,
                cliente_telefone TEXT,
                dias_sem_comprar INTEGER NOT NULL,
                frequencia_pedidos INTEGER NOT NULL DEFAULT 1,
                valor_historico REAL NOT NULL DEFAULT 0.0,
                score_rfm REAL NOT NULL DEFAULT 0.0,
                produto_favorito TEXT,
                preco_original REAL,
                desconto_sugerido_pct REAL NOT NULL,
                preco_oferta REAL NOT NULL,
                margem_final_pct REAL,
                explicacao TEXT,
                mensagem_sugerida TEXT,
                whatsapp_url TEXT,
                status TEXT NOT NULL DEFAULT 'pendente',
                atualizado_em TEXT NOT NULL,
                FOREIGN KEY (lote_id) REFERENCES lotes(id) ON DELETE CASCADE
            );
            """
        )

        colunas_rfm = [
            ("frequencia_pedidos", "INTEGER NOT NULL DEFAULT 1"),
            ("valor_historico", "REAL NOT NULL DEFAULT 0.0"),
            ("score_rfm", "REAL NOT NULL DEFAULT 0.0"),
        ]
        for nome_col, definicao in colunas_rfm:
            try:
                conn.execute(f"ALTER TABLE acoes ADD COLUMN {nome_col} {definicao};")
            except sqlite3.OperationalError:
                pass

        try:
            conn.execute("ALTER TABLE lotes ADD COLUMN colunas_json TEXT;")
        except sqlite3.OperationalError:
            pass


def _parse_colunas_json(raw: Any) -> list[str]:
    if not raw:
        return []
    if isinstance(raw, list):
        return [str(c) for c in raw if c]
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(c) for c in parsed if c]
    except (TypeError, ValueError):
        pass
    return []


def salvar_lote_e_acoes(
    arquivo_nome: str,
    dias_inatividade: int,
    margem_minima: float,
    resultado: dict[str, Any],
    colunas_detectadas: list[str] | None = None,
) -> dict[str, Any]:
    init_db()
    agora = datetime.now(timezone.utc).isoformat()
    data_ref = resultado.get("data_referencia")
    acoes_brutas = resultado.get("acoes") or []
    total_risco = int(resultado.get("total_clientes_risco", len(acoes_brutas)))
    valor_recuperavel = float(resultado.get("valor_total_recuperavel", 0.0))
    cols_limpas = [str(c) for c in (colunas_detectadas or []) if c]
    colunas_json = json.dumps(cols_limpas, ensure_ascii=False) if cols_limpas else None

    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO lotes (
                arquivo_nome,
                data_referencia,
                dias_inatividade,
                margem_minima,
                total_clientes_risco,
                valor_total_recuperavel,
                colunas_json,
                criado_em
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                arquivo_nome,
                data_ref,
                dias_inatividade,
                margem_minima,
                total_risco,
                valor_recuperavel,
                colunas_json,
                agora,
            ),
        )
        lote_id = cursor.lastrowid

        acoes_salvas: list[dict[str, Any]] = []
        for item in acoes_brutas:
            cliente_nome = item.get("cliente_nome", "Cliente")
            existente = conn.execute(
                """
                SELECT id, status FROM acoes
                WHERE LOWER(cliente_nome) = LOWER(?) AND status IN ('pendente', 'aprovada')
                ORDER BY id DESC LIMIT 1
                """,
                (cliente_nome,),
            ).fetchone()

            if existente:
                conn.execute(
                    """
                    UPDATE acoes SET
                        lote_id = ?,
                        cliente_telefone = ?,
                        dias_sem_comprar = ?,
                        frequencia_pedidos = ?,
                        valor_historico = ?,
                        score_rfm = ?,
                        produto_favorito = ?,
                        preco_original = ?,
                        desconto_sugerido_pct = ?,
                        preco_oferta = ?,
                        margem_final_pct = ?,
                        explicacao = ?,
                        mensagem_sugerida = ?,
                        whatsapp_url = ?,
                        atualizado_em = ?
                    WHERE id = ?
                    """,
                    (
                        lote_id,
                        item.get("cliente_telefone"),
                        int(item.get("dias_sem_comprar", 0)),
                        int(item.get("frequencia_pedidos", 1)),
                        float(item.get("valor_historico", 0.0)),
                        float(item.get("score_rfm", 0.0)),
                        item.get("produto_favorito"),
                        item.get("preco_original"),
                        float(item.get("desconto_sugerido_pct", 0)),
                        float(item.get("preco_oferta", 0.0)),
                        item.get("margem_final_pct"),
                        item.get("explicacao"),
                        item.get("mensagem_sugerida"),
                        item.get("whatsapp_url"),
                        agora,
                        existente["id"],
                    ),
                )
                acoes_salvas.append(
                    {
                        "id": existente["id"],
                        "lote_id": lote_id,
                        "status": existente["status"],
                        **item,
                    }
                )
            else:
                cur_acao = conn.execute(
                    """
                    INSERT INTO acoes (
                        lote_id,
                        cliente_nome,
                        cliente_telefone,
                        dias_sem_comprar,
                        frequencia_pedidos,
                        valor_historico,
                        score_rfm,
                        produto_favorito,
                        preco_original,
                        desconto_sugerido_pct,
                        preco_oferta,
                        margem_final_pct,
                        explicacao,
                        mensagem_sugerida,
                        whatsapp_url,
                        status,
                        atualizado_em
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendente', ?)
                    """,
                    (
                        lote_id,
                        cliente_nome,
                        item.get("cliente_telefone"),
                        int(item.get("dias_sem_comprar", 0)),
                        int(item.get("frequencia_pedidos", 1)),
                        float(item.get("valor_historico", 0.0)),
                        float(item.get("score_rfm", 0.0)),
                        item.get("produto_favorito"),
                        item.get("preco_original"),
                        float(item.get("desconto_sugerido_pct", 0)),
                        float(item.get("preco_oferta", 0.0)),
                        item.get("margem_final_pct"),
                        item.get("explicacao"),
                        item.get("mensagem_sugerida"),
                        item.get("whatsapp_url"),
                        agora,
                    ),
                )
                acoes_salvas.append(
                    {
                        "id": cur_acao.lastrowid,
                        "lote_id": lote_id,
                        "status": "pendente",
                        **item,
                    }
                )

    return {
        "lote_id": lote_id,
        "data_referencia": data_ref,
        "total_clientes_risco": total_risco,
        "valor_total_recuperavel": valor_recuperavel,
        "colunas_detectadas": cols_limpas,
        "acoes": acoes_salvas,
    }


def listar_fila(status: str | None = None, lote_id: int | None = None) -> dict[str, Any]:
    init_db()
    filtros: list[str] = []
    params: list[Any] = []

    if status:
        filtros.append("status = ?")
        params.append(status)
    if lote_id is not None:
        filtros.append("lote_id = ?")
        params.append(lote_id)

    where_sql = f"WHERE {' AND '.join(filtros)}" if filtros else ""

    with get_connection() as conn:
        rows = conn.execute(
            f"""
            SELECT *
            FROM acoes
            {where_sql}
            ORDER BY score_rfm DESC, dias_sem_comprar DESC, id ASC
            """,
            params,
        ).fetchall()

        resumo_rows = conn.execute(
            """
            SELECT
                status,
                COUNT(*) AS qtd,
                COALESCE(SUM(preco_oferta), 0.0) AS soma
            FROM acoes
            GROUP BY status
            """
        ).fetchall()

        ultimo_lote = conn.execute(
            "SELECT * FROM lotes ORDER BY id DESC LIMIT 1"
        ).fetchone()

    totais = {
        "pendente": {"qtd": 0, "valor": 0.0},
        "aprovada": {"qtd": 0, "valor": 0.0},
        "convertida": {"qtd": 0, "valor": 0.0},
        "descartada": {"qtd": 0, "valor": 0.0},
    }
    for r in resumo_rows:
        st = r["status"]
        if st in totais:
            totais[st] = {"qtd": int(r["qtd"]), "valor": round(float(r["soma"]), 2)}

    lote_dict = dict(ultimo_lote) if ultimo_lote else None
    colunas_detectadas = _parse_colunas_json(lote_dict.get("colunas_json")) if lote_dict else []
    if lote_dict:
        lote_dict["colunas"] = colunas_detectadas

    return {
        "ultimo_lote": lote_dict,
        "colunas_detectadas": colunas_detectadas,
        "totais": totais,
        "acoes": [dict(r) for r in rows],
    }


def atualizar_acao(
    acao_id: int,
    status: str | None = None,
    mensagem_sugerida: str | None = None,
) -> dict[str, Any] | None:
    init_db()
    campos: list[str] = []
    params: list[Any] = []

    if status is not None:
        if status not in STATUS_PERMITIDOS:
            raise ValueError(f"Status inválido: '{status}'.")
        campos.append("status = ?")
        params.append(status)
    if mensagem_sugerida is not None:
        campos.append("mensagem_sugerida = ?")
        params.append(mensagem_sugerida)

    if not campos:
        with get_connection() as conn:
            row = conn.execute("SELECT * FROM acoes WHERE id = ?", (acao_id,)).fetchone()
            return dict(row) if row else None

    campos.append("atualizado_em = ?")
    params.append(datetime.now(timezone.utc).isoformat())
    params.append(acao_id)

    with get_connection() as conn:
        cur = conn.execute(
            f"UPDATE acoes SET {', '.join(campos)} WHERE id = ?",
            params,
        )
        if cur.rowcount == 0:
            return None
        row = conn.execute("SELECT * FROM acoes WHERE id = ?", (acao_id,)).fetchone()
        return dict(row) if row else None


def limpar_fila() -> None:
    init_db()
    with get_connection() as conn:
        conn.execute("DELETE FROM acoes;")
        conn.execute("DELETE FROM lotes;")
