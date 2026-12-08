import csv
import io
import re
from datetime import datetime
from typing import Any


def _limpar_numero(valor: Any, padrao: float = 0.0) -> float:
    if valor is None:
        return padrao
    if isinstance(valor, (int, float)):
        return float(valor)
    texto = str(valor).strip()
    if not texto or texto.lower() in {"nan", "none", "null"}:
        return padrao
    texto = re.sub(r"[R$\s]", "", texto)
    if "," in texto and "." in texto:
        texto = texto.replace(".", "").replace(",", ".")
    elif "," in texto:
        texto = texto.replace(",", ".")
    try:
        return float(texto)
    except ValueError:
        return padrao


def _limpar_telefone(valor: Any) -> str:
    if valor is None:
        return ""
    return re.sub(r"\D", "", str(valor))


def _parse_data(texto: str) -> datetime:
    valor = str(texto).strip()
    formatos = ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%Y/%m/%d", "%d/%m/%y")
    for fmt in formatos:
        try:
            return datetime.strptime(valor[:10], fmt)
        except ValueError:
            continue
    raise ValueError(f"Formato de data inválido: '{texto}'. Use AAAA-MM-DD ou DD/MM/AAAA.")


def _decodificar_csv(conteudo: bytes | str) -> str:
    if isinstance(conteudo, str):
        return conteudo
    for encoding in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            return conteudo.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise ValueError("Não foi possível decodificar o arquivo CSV. Salve como UTF-8 ou Latin-1.")


def _normalizar_cabecalho(col: str) -> str:
    chave = col.strip().lower()
    aliases = {
        "id_venda": "id_pedido",
        "pedido": "id_pedido",
        "data": "data_compra",
        "cliente": "cliente_nome",
        "nome": "cliente_nome",
        "telefone": "cliente_telefone",
        "whatsapp": "cliente_telefone",
        "celular": "cliente_telefone",
        "item": "produto",
        "qtde": "quantidade",
        "qtd": "quantidade",
        "valor_unitario": "preco_unitario",
        "preco": "preco_unitario",
        "custo": "custo_unitario",
    }
    return aliases.get(chave, chave)


def ler_csv_tolerante(conteudo: bytes | str) -> list[dict[str, Any]]:
    texto = _decodificar_csv(conteudo)
    linhas_nao_vazias = [linha for linha in texto.splitlines() if linha.strip()]
    if len(linhas_nao_vazias) < 2:
        raise ValueError("A planilha está vazia ou contém apenas o cabeçalho.")

    primeira_linha = linhas_nao_vazias[0]
    delimitador = ";" if primeira_linha.count(";") > primeira_linha.count(",") else ","

    leitor = csv.DictReader(io.StringIO("\n".join(linhas_nao_vazias)), delimiter=delimitador)
    if not leitor.fieldnames:
        raise ValueError("Cabeçalho da planilha não encontrado.")

    mapa_colunas = {_normalizar_cabecalho(col): col for col in leitor.fieldnames if col}
    obrigatorias = {
        "id_pedido",
        "data_compra",
        "cliente_nome",
        "produto",
        "quantidade",
        "preco_unitario",
    }
    faltantes = obrigatorias - set(mapa_colunas.keys())
    if faltantes:
        raise ValueError(f"Colunas obrigatórias ausentes: {', '.join(sorted(faltantes))}")

    registros: list[dict[str, Any]] = []
    for linha in leitor:
        nome = str(linha.get(mapa_colunas["cliente_nome"], "")).strip()
        if not nome:
            continue

        preco_unit = _limpar_numero(linha.get(mapa_colunas["preco_unitario"]), 0.0)
        custo_unit = (
            _limpar_numero(linha.get(mapa_colunas["custo_unitario"]), -1.0)
            if "custo_unitario" in mapa_colunas
            else -1.0
        )
        if custo_unit < 0:
            custo_unit = round(preco_unit * 0.60, 4)

        registros.append(
            {
                "id_pedido": str(linha.get(mapa_colunas["id_pedido"], "")).strip(),
                "data_compra": str(linha.get(mapa_colunas["data_compra"], "")).strip(),
                "cliente_nome": nome,
                "cliente_telefone": _limpar_telefone(
                    linha.get(mapa_colunas["cliente_telefone"], "")
                    if "cliente_telefone" in mapa_colunas
                    else ""
                ),
                "produto": str(linha.get(mapa_colunas["produto"], "")).strip(),
                "quantidade": _limpar_numero(linha.get(mapa_colunas["quantidade"]), 1.0),
                "preco_unitario": preco_unit,
                "custo_unitario": custo_unit,
            }
        )

    if not registros:
        raise ValueError("Nenhum registro válido de compra encontrado na planilha.")
    return registros


def _calcular_oferta_segura(
    preco_base: float,
    custo_base: float,
    margem_minima: float,
) -> tuple[float, float, float]:
    if preco_base <= 0:
        return 0.0, 0.0, 0.0

    for desconto in (0.15, 0.10, 0.05, 0.0):
        preco_oferta = preco_base * (1.0 - desconto)
        if preco_oferta <= 0:
            continue
        margem_projetada = (preco_oferta - custo_base) / preco_oferta
        if margem_projetada >= margem_minima or desconto == 0.0:
            return (
                round(desconto * 100, 1),
                round(preco_oferta, 2),
                round(margem_projetada * 100, 1),
            )

    margem_atual = ((preco_base - custo_base) / preco_base) * 100
    return 0.0, round(preco_base, 2), round(margem_atual, 1)


def _montar_whatsapp_url(telefone: str, mensagem: str) -> str | None:
    from urllib.parse import quote

    digitos = _limpar_telefone(telefone)
    if not digitos:
        return None
    if len(digitos) in (10, 11) and not digitos.startswith("55"):
        digitos = f"55{digitos}"
    return f"https://wa.me/{digitos}?text={quote(mensagem)}"


def analisar_churn(
    dados: bytes | str | list[dict[str, Any]] | Any,
    dias_inatividade: int = 45,
    margem_minima: float = 0.20,
) -> dict[str, Any]:
    if isinstance(dados, (bytes, str)):
        registros = ler_csv_tolerante(dados)
    elif hasattr(dados, "to_dict"):
        registros = dados.to_dict(orient="records")
    else:
        registros = list(dados)

    if not registros:
        raise ValueError("Nenhum registro válido de compra encontrado.")

    pedidos_por_cliente: dict[str, dict[str, Any]] = {}
    data_referencia: datetime | None = None

    for item in registros:
        nome = str(item.get("cliente_nome", "")).strip()
        if not nome:
            continue

        data_compra = _parse_data(str(item.get("data_compra", "")))
        if data_referencia is None or data_compra > data_referencia:
            data_referencia = data_compra

        id_pedido = str(item.get("id_pedido", "")).strip()
        produto = str(item.get("produto", "")).strip()
        telefone = _limpar_telefone(item.get("cliente_telefone", ""))
        qtd = _limpar_numero(item.get("quantidade"), 1.0)
        preco_unit = _limpar_numero(item.get("preco_unitario"), 0.0)
        custo_raw = item.get("custo_unitario")
        custo_unit = (
            _limpar_numero(custo_raw, -1.0)
            if custo_raw is not None and str(custo_raw).strip() != ""
            else -1.0
        )
        if custo_unit < 0:
            custo_unit = round(preco_unit * 0.60, 4)

        valor_item = preco_unit * qtd

        registro = pedidos_por_cliente.setdefault(
            nome,
            {
                "cliente_nome": nome,
                "cliente_telefone": telefone,
                "pedidos": set(),
                "valor_historico": 0.0,
                "ultima_data": data_compra,
                "produto_favorito": produto,
                "preco_original": preco_unit,
                "custo_unitario": custo_unit,
            },
        )

        if telefone and not registro["cliente_telefone"]:
            registro["cliente_telefone"] = telefone

        registro["pedidos"].add(id_pedido or f"{data_compra.isoformat()}-{produto}")
        registro["valor_historico"] += valor_item

        if data_compra >= registro["ultima_data"]:
            registro["ultima_data"] = data_compra
            registro["produto_favorito"] = produto
            registro["preco_original"] = preco_unit
            registro["custo_unitario"] = custo_unit

    if not pedidos_por_cliente or data_referencia is None:
        raise ValueError("Nenhum registro válido de compra encontrado na planilha.")

    inativos = []
    for c in pedidos_por_cliente.values():
        dias_sem = (data_referencia - c["ultima_data"]).days
        if dias_sem >= dias_inatividade:
            freq = max(len(c["pedidos"]), 1)
            inativos.append(
                {
                    **c,
                    "dias_sem_comprar": dias_sem,
                    "frequencia_pedidos": freq,
                }
            )

    max_valor = max((c["valor_historico"] for c in inativos), default=1.0) or 1.0
    max_freq = max((c["frequencia_pedidos"] for c in inativos), default=1) or 1
    max_dias = max((c["dias_sem_comprar"] for c in inativos), default=1) or 1

    acoes: list[dict[str, Any]] = []
    for c in inativos:
        preco_orig = round(c["preco_original"], 2)
        desconto_pct, preco_oferta, margem_final = _calcular_oferta_segura(
            preco_base=preco_orig,
            custo_base=c["custo_unitario"],
            margem_minima=margem_minima,
        )

        norm_m = (c["valor_historico"] / max_valor) * 100
        norm_f = (c["frequencia_pedidos"] / max_freq) * 100
        norm_r = (1.0 - (c["dias_sem_comprar"] / (max_dias + 1))) * 100
        score_rfm = round((norm_m * 0.50) + (norm_f * 0.30) + (norm_r * 0.20), 1)

        primeiro_nome = c["cliente_nome"].split()[0]
        if desconto_pct > 0:
            mensagem = (
                f"Olá {primeiro_nome}! Faz {c['dias_sem_comprar']} dias desde seu último pedido conosco. "
                f"Liberamos {int(desconto_pct)}% OFF exclusivo no seu item favorito ({c['produto_favorito']}), "
                f"de R$ {preco_orig:.2f} por R$ {preco_oferta:.2f}. Quer que eu separe uma unidade?"
            )
            explicacao = (
                f"Desconto de {int(desconto_pct)}% aplicado preservando margem líquida de "
                f"{margem_final:.1f}% (piso mínimo exigido: {margem_minima * 100:.0f}%)."
            )
        else:
            mensagem = (
                f"Olá {primeiro_nome}! Sentimos sua falta por aqui. Chegou reposição de "
                f"{c['produto_favorito']} (R$ {preco_orig:.2f}) e separei prioridade para você. "
                f"Posso confirmar o envio?"
            )
            explicacao = (
                f"Sem desconto (0% OFF) para proteger o piso de margem de {margem_minima * 100:.0f}% "
                f"(margem atual do item: {margem_final:.1f}%)."
            )

        acoes.append(
            {
                "cliente_nome": c["cliente_nome"],
                "cliente_telefone": c["cliente_telefone"],
                "dias_sem_comprar": c["dias_sem_comprar"],
                "frequencia_pedidos": c["frequencia_pedidos"],
                "valor_historico": round(c["valor_historico"], 2),
                "score_rfm": score_rfm,
                "produto_favorito": c["produto_favorito"],
                "preco_original": preco_orig,
                "desconto_sugerido_pct": desconto_pct,
                "preco_oferta": preco_oferta,
                "margem_final_pct": margem_final,
                "explicacao": explicacao,
                "mensagem_sugerida": mensagem,
                "whatsapp_url": _montar_whatsapp_url(c["cliente_telefone"], mensagem),
            }
        )

    acoes.sort(key=lambda item: (item["score_rfm"], item["valor_historico"]), reverse=True)
    valor_total_recuperavel = round(sum(a["preco_oferta"] for a in acoes), 2)

    return {
        "data_referencia": data_referencia.strftime("%Y-%m-%d"),
        "total_clientes_analisados": len(pedidos_por_cliente),
        "total_clientes_risco": len(acoes),
        "valor_total_recuperavel": valor_total_recuperavel,
        "acoes": acoes,
    }