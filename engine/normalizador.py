import contextvars, csv, io, re, unicodedata

mapeamento_ctx = contextvars.ContextVar("mapeamento_ctx", default=None)
colunas_detectadas_ctx = contextvars.ContextVar("colunas_detectadas_ctx", default=None)


class ColunasNaoMapeadasError(ValueError):
    def __init__(self, colunas_planilha, faltando):
        self.colunas_planilha = colunas_planilha
        self.faltando = faltando
        super().__init__(f"Mapeamento necessario para: {', '.join(faltando)}")


ALIASES = {
    "id_pedido": {
        "id_pedido", "pedido", "id", "codigo", "cod_pedido", "nota", "nf",
        "ordem", "order_id", "order", "id_venda", "venda_id", "cod_venda"
    },
    "data_compra": {
        "data_compra", "data", "dt_compra", "dt_venda", "data_venda",
        "emissao", "data_pedido", "date", "order_date", "created_at"
    },
    "cliente_nome": {
        "cliente_nome", "cliente", "nome_cliente", "nome", "nome_completo",
        "consumidor", "razao_social", "comprador", "customer", "customer_name",
        "client", "client_name", "destinatario", "pagador", "sacado", "titular",
        "cliente_id", "id_cliente", "cod_cliente", "codigo_cliente",
        "customer_id", "client_id", "cpf", "cnpj", "email"
    },
    "produto": {
        "produto", "item", "descricao", "servico", "nome_produto",
        "mercadoria", "product", "product_name", "sku"
    },
    "quantidade": {
        "quantidade", "qtd", "qtde", "itens", "unidades", "qty", "quantity"
    },
    "preco_unitario": {
        "preco_unitario", "preco", "valor_unitario", "vlr_unitario",
        "valor", "preco_venda", "price", "unit_price"
    },
    "valor_total": {
        "valor_total", "total", "vlr_total", "faturamento", "subtotal",
        "receita", "amount", "total_price"
    },
    "cliente_telefone": {
        "cliente_telefone", "telefone", "celular", "whatsapp", "fone",
        "contato", "tel", "phone", "mobile"
    },
    "custo_unitario": {
        "custo_unitario", "custo", "vlr_custo", "preco_custo", "cost", "unit_cost"
    },
}

COLUNAS_SAIDA = [
    "id_pedido",
    "data_compra",
    "cliente_nome",
    "produto",
    "quantidade",
    "preco_unitario",
    "cliente_telefone",
    "custo_unitario",
]


def _limpar(txt):
    s = "".join(
        c for c in unicodedata.normalize("NFKD", (txt or "").strip().lower())
        if not unicodedata.combining(c)
    )
    return re.sub(r"[^a-z0-9]+", "_", s).strip("_")


def _data(val):
    t = (val or "").strip().split(" ")[0]
    m = re.match(r"^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})$", t)
    if m:
        return f"{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}"
    m2 = re.match(r"^(\d{4})[/\-](\d{1,2})[/\-](\d{1,2})$", t)
    if m2:
        return f"{m2.group(1)}-{int(m2.group(2)):02d}-{int(m2.group(3)):02d}"
    return t


def _num(val, padrao="0"):
    t = (val or "").strip().replace("R$", "").replace(" ", "")
    if not t:
        return padrao
    if "," in t and "." in t:
        t = t.replace(".", "").replace(",", ".")
    elif "," in t:
        t = t.replace(",", ".")
    return t


def _xlsx_para_csv(raw):
    import openpyxl

    wb = openpyxl.load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
    ws = wb.active
    buf = io.StringIO()
    w = csv.writer(buf)
    for row in ws.iter_rows(values_only=True):
        w.writerow(["" if v is None else str(v) for v in row])
    return buf.getvalue()


def normalizar_csv_bytes(conteudo_bytes: bytes) -> bytes:
    if conteudo_bytes[:4] == b"PK\x03\x04":
        texto = _xlsx_para_csv(conteudo_bytes)
    else:
        texto = None
        for enc in ("utf-8-sig", "utf-8", "latin-1", "cp1252"):
            try:
                texto = conteudo_bytes.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        if texto is None:
            raise ValueError("Codificacao invalida. Salve a planilha em CSV UTF-8.")

    linhas = texto.splitlines()
    primeira = linhas[0] if linhas else ""
    delims = {";": primeira.count(";"), ",": primeira.count(","), "\t": primeira.count("\t")}
    delim = max(delims, key=delims.get) if max(delims.values()) > 0 else ","
    leitor = csv.DictReader(io.StringIO(texto), delimiter=delim)
    originais = [c.strip() for c in (leitor.fieldnames or []) if c and c.strip()]
    if not originais:
        raise ValueError("Planilha vazia ou sem cabecalho.")

    destino_ctx = colunas_detectadas_ctx.get(None)
    if isinstance(destino_ctx, list):
        destino_ctx.clear()
        destino_ctx.extend(originais)

    manual = mapeamento_ctx.get() or {}
    inverso_manual = {col_orig: dest for dest, col_orig in manual.items() if col_orig}
    mapa = {}
    for c in originais:
        if c in inverso_manual:
            mapa[c] = inverso_manual[c]
        else:
            limpa = _limpar(c)
            mapa[c] = next((p for p, s in ALIASES.items() if limpa in s), limpa)

    destinos_encontrados = set(mapa.values())
    faltando = []
    if "cliente_nome" not in destinos_encontrados:
        faltando.append("cliente_nome")
    if "data_compra" not in destinos_encontrados:
        faltando.append("data_compra")
    if "preco_unitario" not in destinos_encontrados and "valor_total" not in destinos_encontrados:
        faltando.append("preco_unitario")
    if faltando:
        raise ColunasNaoMapeadasError(originais, faltando)

    saida = io.StringIO()
    esc = csv.DictWriter(saida, fieldnames=COLUNAS_SAIDA, lineterminator="\n")
    esc.writeheader()
    for idx, row in enumerate(leitor, start=1):
        b = {mapa[k]: (v or "").strip() for k, v in row.items() if k in mapa}
        if not any(b.values()):
            continue
        qtd = _num(b.get("quantidade", ""), "1")
        preco = _num(b.get("preco_unitario", ""), "")
        total = _num(b.get("valor_total", ""), "")
        if not preco and total:
            try:
                preco = f"{float(total) / (float(qtd) or 1.0):.2f}"
            except ValueError:
                preco = total
        esc.writerow({
            "id_pedido": b.get("id_pedido") or f"AUTO-{idx}",
            "data_compra": _data(b.get("data_compra", "")),
            "cliente_nome": b.get("cliente_nome", ""),
            "produto": b.get("produto") or "Item Geral",
            "quantidade": qtd,
            "preco_unitario": preco or "0",
            "cliente_telefone": b.get("cliente_telefone", ""),
            "custo_unitario": _num(b.get("custo_unitario", ""), "0"),
        })
    return saida.getvalue().encode("utf-8")
