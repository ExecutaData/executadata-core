from urllib.parse import quote
import pandas as pd

COLUNAS_OBRIGATORIAS = {
    "id_pedido",
    "data_compra",
    "cliente_nome",
    "produto",
    "quantidade",
    "preco_unitario",
}

ALIASES_COLUNAS = {
    "id_venda": "id_pedido",
    "data": "data_compra",
    "cliente_id": "cliente_nome",
}


def normalizar_colunas(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    renomear = {
        origem: destino
        for origem, destino in ALIASES_COLUNAS.items()
        if origem in df.columns and destino not in df.columns
    }
    return df.rename(columns=renomear)


def analisar_churn(
    df: pd.DataFrame,
    dias_inatividade: int = 45,
    margem_minima: float = 0.20,
    margem_padrao_estimada: float = 0.40,
) -> dict:
    df = normalizar_colunas(df)

    faltantes = COLUNAS_OBRIGATORIAS - set(df.columns)
    if faltantes:
        raise ValueError(f"Colunas obrigatórias ausentes: {', '.join(sorted(faltantes))}")

    custo_estimado = "custo_unitario" not in df.columns
    if custo_estimado:
        df["custo_unitario"] = df["preco_unitario"] * (1 - margem_padrao_estimada)

    if "cliente_telefone" not in df.columns:
        df["cliente_telefone"] = ""
    else:
        df["cliente_telefone"] = df["cliente_telefone"].fillna("")

    df["data_compra"] = pd.to_datetime(df["data_compra"])
    df["receita"] = df["quantidade"] * df["preco_unitario"]

    data_referencia = df["data_compra"].max()
    acoes = []
    valor_total_recuperavel = 0.0

    for (nome, telefone), grupo in df.groupby(["cliente_nome", "cliente_telefone"]):
        ultima_compra = grupo["data_compra"].max()
        dias_sem_comprar = int((data_referencia - ultima_compra).days)

        if dias_sem_comprar <= dias_inatividade:
            continue

        por_produto = (
            grupo.groupby("produto")
            .agg(
                receita_prod=("receita", "sum"),
                preco_medio=("preco_unitario", "mean"),
                custo_medio=("custo_unitario", "mean"),
            )
            .sort_values("receita_prod", ascending=False)
        )

        produto_favorito = por_produto.index[0]
        preco = float(por_produto.iloc[0]["preco_medio"])
        custo = float(por_produto.iloc[0]["custo_medio"])

        margem_atual = (preco - custo) / preco if preco > 0 else 0.0
        desconto_max_possivel = max(0.0, margem_atual - margem_minima)
        desconto_sugerido = min(0.15, round(desconto_max_possivel * 20) / 20)
        desconto_pct = int(round(desconto_sugerido * 100))

        preco_com_desconto = round(preco * (1 - desconto_sugerido), 2)
        margem_final_pct = (
            round(((preco_com_desconto - custo) / preco_com_desconto) * 100, 1)
            if preco_com_desconto > 0
            else 0.0
        )

        primeiro_nome = str(nome).split()[0]
        if desconto_pct > 0:
            mensagem = (
                f"Olá {primeiro_nome}! Faz {dias_sem_comprar} dias desde seu último pedido conosco. "
                f"Liberamos {desconto_pct}% OFF exclusivo no seu item favorito ({produto_favorito}), "
                f"de R$ {preco:.2f} por R$ {preco_com_desconto:.2f}. Quer que eu separe uma unidade?"
            )
        else:
            mensagem = (
                f"Olá {primeiro_nome}! Sentimos sua falta por aqui. "
                f"Chegou reposição de {produto_favorito} (R$ {preco:.2f}) e separei prioridade para você. "
                f"Posso confirmar o envio?"
            )

        telefone_limpo = "".join(filter(str.isdigit, str(telefone)))
        whatsapp_url = f"https://wa.me/{telefone_limpo}?text={quote(mensagem)}" if telefone_limpo else None

        valor_total_recuperavel += preco_com_desconto

        nota_margem = " (estimada, sem coluna de custo)" if custo_estimado else ""
        acoes.append({
            "cliente_nome": str(nome),
            "cliente_telefone": telefone_limpo or None,
            "dias_sem_comprar": dias_sem_comprar,
            "produto_favorito": produto_favorito,
            "preco_original": round(preco, 2),
            "desconto_sugerido_pct": desconto_pct,
            "preco_oferta": preco_com_desconto,
            "margem_final_pct": margem_final_pct,
            "explicacao": (
                f"Inativo há {dias_sem_comprar} dias. Margem original de {round(margem_atual * 100, 1)}%{nota_margem} "
                f"permite {desconto_pct}% de desconto mantendo {margem_final_pct}% de lucro líquido."
            ),
            "mensagem_sugerida": mensagem,
            "whatsapp_url": whatsapp_url,
        })

    acoes.sort(key=lambda x: x["dias_sem_comprar"], reverse=True)

    return {
        "data_referencia": data_referencia.strftime("%Y-%m-%d"),
        "total_clientes_risco": len(acoes),
        "valor_total_recuperavel": round(valor_total_recuperavel, 2),
        "acoes": acoes,
    }


if __name__ == "__main__":
    df_teste = pd.read_csv("datasets/vendas_ficticias.csv")
    resultado = analisar_churn(df_teste)
    print(f"Data de referência: {resultado['data_referencia']}")
    print(f"Clientes em risco: {resultado['total_clientes_risco']}")
    print(f"Valor recuperável: R$ {resultado['valor_total_recuperavel']:.2f}")
    for acao in resultado["acoes"]:
        print(
            f"- {acao['cliente_nome']} ({acao['dias_sem_comprar']}d) -> "
            f"{acao['desconto_sugerido_pct']}% OFF em {acao['produto_favorito']} (R$ {acao['preco_oferta']:.2f})"
        )