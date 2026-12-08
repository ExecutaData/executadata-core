const state = {
  acoes: [],
  totais: null,
  ultimoLote: null,
  colunasDetectadas: [],
  mapeamentoManual: {},
  filtroStatus: "",
  filtroRfm: "",
  busca: "",
  ordenacao: "rfm",
};

const ALIASES_FRONT = {
  cliente_nome: [
    "cliente_nome", "cliente", "nome_cliente", "nome", "nome_completo",
    "consumidor", "razao_social", "comprador", "customer", "customer_name",
    "client", "client_name", "destinatario", "pagador", "sacado", "titular",
    "cliente_id", "id_cliente", "cod_cliente", "codigo_cliente", "cad_pessoa",
    "cpf", "cnpj", "email"
  ],
  data_compra: [
    "data_compra", "data", "dt_compra", "dt_venda", "data_venda",
    "dia_movimento", "emissao", "data_pedido", "date", "order_date", "created_at"
  ],
  preco_unitario: [
    "preco_unitario", "preco", "valor_unitario", "vlr_unitario", "vlr_bruto_un",
    "valor", "preco_venda", "price", "unit_price", "valor_total", "total",
    "vlr_total", "faturamento", "subtotal", "receita", "amount"
  ],
  produto: [
    "produto", "produto_favorito", "item", "descricao", "desc_oferta",
    "servico", "nome_produto", "mercadoria", "product", "product_name", "sku"
  ],
  quantidade: [
    "quantidade", "qtd", "qtde", "itens", "unidades", "vol_pecas", "qty", "quantity"
  ],
  cliente_telefone: [
    "cliente_telefone", "telefone", "celular", "whatsapp", "num_zap",
    "fone", "contato", "tel", "phone", "mobile"
  ],
  id_pedido: [
    "id_pedido", "pedido", "num_transacao", "id", "codigo", "cod_pedido",
    "nota", "nf", "ordem", "order_id", "id_venda", "venda_id"
  ],
  custo_unitario: [
    "custo_unitario", "custo", "vlr_custo", "preco_custo", "cost", "unit_cost"
  ],
};

const CAMPOS_DESCRICAO = {
  cliente_nome: "Cliente (nome, ID ou documento)",
  data_compra: "Data da compra / movimento",
  preco_unitario: "Preço unitário / valor da venda",
  produto: "Produto / item / oferta",
  quantidade: "Quantidade / volume",
  cliente_telefone: "Telefone / WhatsApp",
  id_pedido: "ID do pedido / transação",
  custo_unitario: "Custo unitário",
};

const els = {
  formAnalise: document.getElementById("formAnalise"),
  csvFile: document.getElementById("csvFile"),
  dropzone: document.getElementById("dropzone"),
  fileLabel: document.getElementById("fileLabel"),
  diasInatividade: document.getElementById("diasInatividade"),
  margemMinima: document.getElementById("margemMinima"),
  btnAnalisar: document.getElementById("btnAnalisar"),
  btnDashboard: document.getElementById("btnDashboard"),
  btnFecharDashboard: document.getElementById("btnFecharDashboard"),
  dashboardModal: document.getElementById("dashboardModal"),
  dashSubtitle: document.getElementById("dashSubtitle"),
  dashKpis: document.getElementById("dashKpis"),
  dashSchemaList: document.getElementById("dashSchemaList"),
  dashInatividadeBars: document.getElementById("dashInatividadeBars"),
  dashProdutosBars: document.getElementById("dashProdutosBars"),
  dashStatusBars: document.getElementById("dashStatusBars"),
  btnModeloCsv: document.getElementById("btnModeloCsv"),
  btnExportarCsv: document.getElementById("btnExportarCsv"),
  btnLimparFila: document.getElementById("btnLimparFila"),
  statusBar: document.getElementById("statusBar"),
  kpiPotencialValor: document.getElementById("kpiPotencialValor"),
  kpiPotencialQtd: document.getElementById("kpiPotencialQtd"),
  kpiConvertidoValor: document.getElementById("kpiConvertidoValor"),
  kpiConvertidoQtd: document.getElementById("kpiConvertidoQtd"),
  kpiDescontoMargem: document.getElementById("kpiDescontoMargem"),
  kpiTicketMeta: document.getElementById("kpiTicketMeta"),
  kpiUltimoLote: document.getElementById("kpiUltimoLote"),
  kpiDataRef: document.getElementById("kpiDataRef"),
  rfmBar: document.getElementById("rfmBar"),
  statusTabs: document.getElementById("statusTabs"),
  buscaInput: document.getElementById("buscaInput"),
  ordenacaoSelect: document.getElementById("ordenacaoSelect"),
  listaAcoes: document.getElementById("listaAcoes"),
};

function limparChaveColuna(nome) {
  return String(nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function extrairColunasDaResposta(data) {
  if (!data || typeof data !== "object") return [];
  const possiveis = [
    data.colunas_planilha,
    data.colunas_detectadas,
    data.colunas,
    data.headers,
    data.ultimo_lote && data.ultimo_lote.colunas,
  ];
  for (const lista of possiveis) {
    if (Array.isArray(lista) && lista.length > 0) {
      return lista.map((c) => String(c));
    }
  }
  return [];
}

function resolverDicionarioColunas() {
  const dicionario = [];
  const colunasOriginais = state.colunasDetectadas || [];
  const mapaLimpoParaOriginal = {};

  colunasOriginais.forEach((orig) => {
    const limpa = limparChaveColuna(orig);
    if (limpa && !mapaLimpoParaOriginal[limpa]) {
      mapaLimpoParaOriginal[limpa] = orig;
    }
  });

  Object.keys(CAMPOS_DESCRICAO).forEach((campoCanonico) => {
    let colunaEncontrada = null;
    let origem = "padrão do sistema";

    if (state.mapeamentoManual && state.mapeamentoManual[campoCanonico]) {
      colunaEncontrada = state.mapeamentoManual[campoCanonico];
      origem = "mapeado manualmente";
    } else {
      const aliases = ALIASES_FRONT[campoCanonico] || [campoCanonico];
      for (const alias of aliases) {
        const aliasLimpo = limparChaveColuna(alias);
        if (mapaLimpoParaOriginal[aliasLimpo]) {
          colunaEncontrada = mapaLimpoParaOriginal[aliasLimpo];
          origem = "detectado na planilha";
          break;
        }
      }
    }

    if (!colunaEncontrada && state.acoes.length > 0) {
      const amostra = state.acoes[0];
      if (campoCanonico === "produto" && "produto_favorito" in amostra) {
        colunaEncontrada = "produto_favorito";
        origem = "campo da fila";
      } else if (campoCanonico === "preco_unitario" && "preco_original" in amostra) {
        colunaEncontrada = "preco_original";
        origem = "campo da fila";
      } else if (campoCanonico in amostra) {
        colunaEncontrada = campoCanonico;
        origem = "campo da fila";
      }
    }

    dicionario.push({
      campoCanonico,
      descricao: CAMPOS_DESCRICAO[campoCanonico],
      colunaPlanilha: colunaEncontrada || "Não informada / automática",
      origem,
    });
  });

  return dicionario;
}

function inspecionarCabecalhoArquivo(file) {
  return new Promise((resolve) => {
    if (!file || !file.name.toLowerCase().endsWith(".csv")) {
      resolve([]);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const texto = String(reader.result || "");
        const primeiraLinha = texto.split(/\r?\n/).find((l) => l.trim().length > 0) || "";
        const delims = [";", ",", "\t"];
        let melhorDelim = ",";
        let maiorContagem = -1;
        for (const d of delims) {
          const qtd = primeiraLinha.split(d).length - 1;
          if (qtd > maiorContagem) {
            maiorContagem = qtd;
            melhorDelim = d;
          }
        }
        const cols = primeiraLinha
          .split(melhorDelim)
          .map((c) => c.replace(/^["']|["']$/g, "").trim())
          .filter(Boolean);
        resolve(cols);
      } catch (_) {
        resolve([]);
      }
    };
    reader.onerror = () => resolve([]);
    reader.readAsText(file.slice(0, 4096), "utf-8");
  });
}

function renderizarBarras(container, itens, formatadorValor) {
  container.innerHTML = "";
  if (!itens || itens.length === 0) {
    container.innerHTML = `<div class="ed-dash-hint">Sem dados suficientes para exibir neste gráfico.</div>`;
    return;
  }

  const maxVal = Math.max(...itens.map((i) => Number(i.valor || 0)), 1);

  itens.forEach((item) => {
    const val = Number(item.valor || 0);
    const pct = Math.max(0, Math.min(100, (val / maxVal) * 100));
    const wrap = document.createElement("div");
    wrap.className = "ed-bar-item";
    wrap.innerHTML = `
      <div class="ed-bar-top">
        <span>${item.rotulo}</span>
        <strong>${formatadorValor ? formatadorValor(val, item) : val}</strong>
      </div>
      <div class="ed-bar-track">
        <div class="ed-bar-fill" style="width:${pct.toFixed(1)}%"></div>
      </div>
    `;
    container.appendChild(wrap);
  });
}

function abrirDashboardModal() {
  const totalClientes = state.acoes.length;
  const somaOferta = state.acoes.reduce((acc, a) => acc + Number(a.preco_oferta || 0), 0);
  const somaHistorico = state.acoes.reduce((acc, a) => acc + Number(a.valor_historico || 0), 0);
  const mediaDias = totalClientes > 0
    ? Math.round(state.acoes.reduce((acc, a) => acc + Number(a.dias_sem_comprar || 0), 0) / totalClientes)
    : 0;

  const nomeLote = state.ultimoLote?.arquivo_nome || "Fila salva no sistema";
  els.dashSubtitle.textContent = `Base analisada: ${nomeLote} • ${totalClientes} registro(s) na fila`;

  els.dashKpis.innerHTML = `
    <div class="ed-dash-kpi">
      <span>Clientes Analisados</span>
      <strong>${totalClientes}</strong>
    </div>
    <div class="ed-dash-kpi">
      <span>Valor Histórico da Base</span>
      <strong>${formatBRL(somaHistorico)}</strong>
    </div>
    <div class="ed-dash-kpi">
      <span>Receita Ofertada na Fila</span>
      <strong>${formatBRL(somaOferta)}</strong>
    </div>
    <div class="ed-dash-kpi">
      <span>Inatividade Média</span>
      <strong>${mediaDias} dias</strong>
    </div>
  `;

  const dicionario = resolverDicionarioColunas();
  els.dashSchemaList.innerHTML = dicionario
    .map(
      (d) => `
      <div class="ed-schema-row">
        <div>
          <span class="ed-schema-canon">${d.descricao}</span>
          <div class="kpi-meta">${d.origem}</div>
        </div>
        <span class="ed-schema-orig">${d.colunaPlanilha}</span>
      </div>
    `
    )
    .join("");

  const faixas = {
    "30 a 60 dias": 0,
    "61 a 90 dias": 0,
    "Mais de 90 dias": 0,
  };
  state.acoes.forEach((a) => {
    const d = Number(a.dias_sem_comprar || 0);
    if (d <= 60) faixas["30 a 60 dias"] += 1;
    else if (d <= 90) faixas["61 a 90 dias"] += 1;
    else faixas["Mais de 90 dias"] += 1;
  });

  renderizarBarras(
    els.dashInatividadeBars,
    Object.keys(faixas).map((k) => ({ rotulo: k, valor: faixas[k] })),
    (v) => `${v} cliente(s)`
  );

  const porProduto = {};
  state.acoes.forEach((a) => {
    const prod = a.produto_favorito || "Item não especificado";
    porProduto[prod] = (porProduto[prod] || 0) + Number(a.preco_oferta || a.valor_historico || 0);
  });
  const topProdutos = Object.entries(porProduto)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([rotulo, valor]) => ({ rotulo, valor }));

  renderizarBarras(els.dashProdutosBars, topProdutos, (v) => formatBRL(v));

  const porStatus = {
    pendente: 0,
    aprovada: 0,
    convertida: 0,
    descartada: 0,
  };
  state.acoes.forEach((a) => {
    const st = a.status || "pendente";
    porStatus[st] = (porStatus[st] || 0) + 1;
  });

  renderizarBarras(
    els.dashStatusBars,
    [
      { rotulo: "Pendentes", valor: porStatus.pendente },
      { rotulo: "Aprovadas", valor: porStatus.aprovada },
      { rotulo: "Convertidas", valor: porStatus.convertida },
      { rotulo: "Descartadas", valor: porStatus.descartada },
    ],
    (v) => `${v} ação(ões)`
  );

  els.dashboardModal.classList.remove("hidden");
}

function fecharDashboardModal() {
  els.dashboardModal.classList.add("hidden");
}

function formatBRL(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function mostrarStatus(texto, tipo = "success") {
  els.statusBar.textContent = texto;
  els.statusBar.className = `status-bar ${tipo}`;
}

function pedirMapeamentoColunas(colunas, faltando) {
  const labels = {
    cliente_nome: "Cliente (Nome, ID, CPF ou E-mail)",
    data_compra: "Data da Compra / Venda",
    preco_unitario: "Preço Unitário ou Valor Total",
  };

  return new Promise((resolve, reject) => {
    const ov = document.createElement("div");
    ov.className = "ed-modal-overlay";

    const card = document.createElement("div");
    card.className = "ed-modal-card";
    card.innerHTML = `
      <h3>Mapear colunas da planilha</h3>
      <p>Identifique qual coluna do seu arquivo corresponde a cada campo obrigatório:</p>
    `;

    const selects = {};
    faltando.forEach((campo) => {
      const wrap = document.createElement("div");
      wrap.className = "ed-modal-field";

      const lb = document.createElement("label");
      lb.textContent = labels[campo] || campo;

      const sel = document.createElement("select");
      colunas.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c;
        opt.textContent = c;
        sel.appendChild(opt);
      });

      selects[campo] = sel;
      wrap.appendChild(lb);
      wrap.appendChild(sel);
      card.appendChild(wrap);
    });

    const actions = document.createElement("div");
    actions.className = "ed-modal-actions";

    const btnCancel = document.createElement("button");
    btnCancel.type = "button";
    btnCancel.className = "btn btn-ghost";
    btnCancel.textContent = "Cancelar";
    btnCancel.onclick = () => {
      ov.remove();
      reject(new Error("Mapeamento de colunas cancelado."));
    };

    const btnOk = document.createElement("button");
    btnOk.type = "button";
    btnOk.className = "btn btn-primary";
    btnOk.textContent = "Confirmar e processar";
    btnOk.onclick = () => {
      const escolha = {};
      Object.keys(selects).forEach((k) => {
        escolha[k] = selects[k].value;
      });
      state.mapeamentoManual = { ...state.mapeamentoManual, ...escolha };
      ov.remove();
      resolve(escolha);
    };

    actions.appendChild(btnCancel);
    actions.appendChild(btnOk);
    card.appendChild(actions);
    ov.appendChild(card);
    document.body.appendChild(ov);
  });
}

function gerarMensagemPorTom(acao, tom) {
  const primeiroNome = String(acao.cliente_nome || "Cliente").split(" ")[0];
  const produto = acao.produto_favorito || "seu item favorito";
  const precoOrig = Number(acao.preco_original || 0).toFixed(2);
  const precoOferta = Number(acao.preco_oferta || 0).toFixed(2);
  const desc = Number(acao.desconto_sugerido_pct || 0);

  if (tom === "direto") {
    return desc > 0
      ? `Olá ${primeiroNome}, liberamos ${desc}% OFF em ${produto} (de R$ ${precoOrig} por R$ ${precoOferta}) válido hoje. Posso reservar para você?`
      : `Olá ${primeiroNome}, temos disponibilidade imediata de ${produto} por R$ ${precoOrig}. Deseja confirmar o pedido?`;
  }

  if (tom === "vip") {
    return desc > 0
      ? `Olá ${primeiroNome}! Como cliente especial da nossa base, separamos uma condição reservada: ${desc}% OFF em ${produto}, saindo por R$ ${precoOferta}. Quer que eu garanta essa unidade?`
      : `Olá ${primeiroNome}! Como cliente recorrente, reservamos prioridade no lote de ${produto} (R$ ${precoOrig}) antes de abrir ao público. Posso separar o seu?`;
  }

  return desc > 0
    ? `Olá ${primeiroNome}! Faz ${acao.dias_sem_comprar} dias desde seu último pedido conosco. Liberamos ${desc}% OFF exclusivo no seu item favorito (${produto}), de R$ ${precoOrig} por R$ ${precoOferta}. Quer que eu separe uma unidade?`
    : `Olá ${primeiroNome}! Sentimos sua falta por aqui. Chegou reposição de ${produto} (R$ ${precoOrig}) e separei prioridade para você. Posso confirmar o envio?`;
}

function montarWhatsappUrl(telefone, mensagem) {
  let limpo = String(telefone || "").replace(/\D/g, "");
  if (!limpo) return null;
  if ((limpo.length === 10 || limpo.length === 11) && !limpo.startsWith("55")) {
    limpo = `55${limpo}`;
  }
  return `https://wa.me/${limpo}?text=${encodeURIComponent(mensagem)}`;
}

async function carregarFila() {
  try {
    const res = await fetch("/fila");
    if (!res.ok) throw new Error("Falha ao consultar a fila salva.");
    const data = await res.json();
    state.acoes = data.acoes || [];
    state.totais = data.totais || null;
    state.ultimoLote = data.ultimo_lote || null;
    const colsApi = extrairColunasDaResposta(data);
    if (colsApi.length > 0) {
      state.colunasDetectadas = colsApi;
    }
    atualizarKpis();
    renderizarLista();
  } catch (err) {
    mostrarStatus(err.message, "error");
  }
}

function atualizarKpis() {
  const t = state.totais || {
    pendente: { qtd: 0, valor: 0 },
    aprovada: { qtd: 0, valor: 0 },
    convertida: { qtd: 0, valor: 0 },
  };

  const potencialValor = (t.pendente?.valor || 0) + (t.aprovada?.valor || 0);
  const potencialQtd = (t.pendente?.qtd || 0) + (t.aprovada?.qtd || 0);
  const convValor = t.convertida?.valor || 0;
  const convQtd = t.convertida?.qtd || 0;

  const baseTaxa = potencialQtd + convQtd;
  const taxaConv = baseTaxa > 0 ? ((convQtd / baseTaxa) * 100).toFixed(1).replace(".", ",") : "0";

  els.kpiPotencialValor.textContent = formatBRL(potencialValor);
  els.kpiPotencialQtd.textContent = `${potencialQtd} cliente(s) aguardando conversão`;

  els.kpiConvertidoValor.textContent = formatBRL(convValor);
  els.kpiConvertidoQtd.textContent = `${convQtd} venda(s) • Taxa ${taxaConv}%`;

  const ativas = state.acoes.filter((a) => a.status !== "descartada");
  if (ativas.length > 0) {
    const mediaDesc = ativas.reduce((acc, a) => acc + Number(a.desconto_sugerido_pct || 0), 0) / ativas.length;
    const mediaMargem = ativas.reduce((acc, a) => acc + Number(a.margem_final_pct || 0), 0) / ativas.length;
    const ticketMedio = ativas.reduce((acc, a) => acc + Number(a.preco_oferta || 0), 0) / ativas.length;
    els.kpiDescontoMargem.textContent = `${mediaDesc.toFixed(1)}% / ${mediaMargem.toFixed(1)}%`;
    els.kpiTicketMeta.textContent = `Ticket médio oferta: ${formatBRL(ticketMedio)}`;
  } else {
    els.kpiDescontoMargem.textContent = "0% / 0%";
    els.kpiTicketMeta.textContent = "Ticket médio oferta: R$ 0,00";
  }

  if (state.ultimoLote) {
    els.kpiUltimoLote.textContent = state.ultimoLote.arquivo_nome;
    els.kpiDataRef.textContent = `Referência: ${state.ultimoLote.data_referencia || "—"}`;
  } else {
    els.kpiUltimoLote.textContent = "Nenhum lote";
    els.kpiDataRef.textContent = "Data de referência: —";
  }

  atualizarBarraRfm();
}

function atualizarBarraRfm() {
  const total = state.acoes.length;
  const alta = state.acoes.filter((a) => Number(a.score_rfm || 0) >= 4.0).length;
  const media = state.acoes.filter((a) => {
    const s = Number(a.score_rfm || 0);
    return s >= 2.5 && s < 4.0;
  }).length;
  const baixa = state.acoes.filter((a) => Number(a.score_rfm || 0) < 2.5).length;

  const pills = [
    { key: "", label: `Todos (${total})` },
    { key: "alta", label: `Alta Prioridade ≥ 4.0 (${alta})` },
    { key: "media", label: `Média Prioridade 2.5–3.9 (${media})` },
    { key: "baixa", label: `Baixa Prioridade < 2.5 (${baixa})` },
  ];

  els.rfmBar.innerHTML = `<span class="rfm-bar-title">Prioridade RFM:</span>`;
  pills.forEach((p) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "rfm-pill" + (state.filtroRfm === p.key ? " active" : "");
    btn.dataset.rfm = p.key;
    btn.textContent = p.label;
    btn.addEventListener("click", () => {
      state.filtroRfm = p.key;
      atualizarBarraRfm();
      renderizarLista();
    });
    els.rfmBar.appendChild(btn);
  });
}

function obterAcoesFiltradas() {
  const termo = state.busca.trim().toLowerCase();
  const filtradas = state.acoes.filter((acao) => {
    if (state.filtroStatus && acao.status !== state.filtroStatus) return false;

    const score = Number(acao.score_rfm || 0);
    if (state.filtroRfm === "alta" && score < 4.0) return false;
    if (state.filtroRfm === "media" && (score < 2.5 || score >= 4.0)) return false;
    if (state.filtroRfm === "baixa" && score >= 2.5) return false;

    if (!termo) return true;
    const alvo = `${acao.cliente_nome} ${acao.produto_favorito || ""}`.toLowerCase();
    return alvo.includes(termo);
  });

  filtradas.sort((a, b) => {
    if (state.ordenacao === "dias") {
      return Number(b.dias_sem_comprar) - Number(a.dias_sem_comprar);
    }
    if (state.ordenacao === "valor") {
      return Number(b.preco_oferta) - Number(a.preco_oferta);
    }
    return Number(b.score_rfm || 0) - Number(a.score_rfm || 0);
  });

  return filtradas;
}

async function patchAcao(id, payload) {
  const res = await fetch(`/acoes/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Não foi possível atualizar a ação.");
  }
  await carregarFila();
}

function renderizarLista() {
  const lista = obterAcoesFiltradas();
  els.listaAcoes.innerHTML = "";

  if (lista.length === 0) {
    els.listaAcoes.innerHTML = `<div class="empty-state">Nenhuma oportunidade encontrada para o filtro selecionado.</div>`;
    return;
  }

  for (const acao of lista) {
    const card = document.createElement("article");
    card.className = "action-card";

    const telefoneTexto = acao.cliente_telefone ? ` • ${acao.cliente_telefone}` : " • Sem telefone";
    const statusLabel = {
      pendente: "Pendente",
      aprovada: "Aprovada",
      convertida: "Convertida",
      descartada: "Descartada",
    }[acao.status] || acao.status;

    card.innerHTML = `
      <div class="card-top">
        <div class="client-title">
          <h3>${acao.cliente_nome}</h3>
          <span class="badge badge-rfm">Score RFM ${Number(acao.score_rfm || 0).toFixed(1)}</span>
          <span class="badge badge-${acao.status}">${statusLabel}</span>
          <span class="kpi-meta">${telefoneTexto}</span>
        </div>
        <div class="kpi-meta">${acao.frequencia_pedidos || 1} pedido(s) • Histórico ${formatBRL(acao.valor_historico)}</div>
      </div>

      <div class="metrics-row">
        <div class="metric-item">
          <span>Inatividade</span>
          <strong>${acao.dias_sem_comprar} dias</strong>
        </div>
        <div class="metric-item">
          <span>Produto favorito</span>
          <strong>${acao.produto_favorito || "—"}</strong>
        </div>
        <div class="metric-item">
          <span>Oferta segura (${acao.desconto_sugerido_pct}% OFF)</span>
          <strong>${formatBRL(acao.preco_oferta)} <small style="color:var(--muted);font-weight:400">(de ${formatBRL(acao.preco_original)})</small></strong>
        </div>
        <div class="metric-item">
          <span>Margem líquida final</span>
          <strong class="text-success">${Number(acao.margem_final_pct || 0).toFixed(1)}%</strong>
        </div>
      </div>

      <p class="explanation">${acao.explicacao || ""}</p>

      <div class="msg-box">
        <div class="msg-header">
          <span>Mensagem de abordagem (editável)</span>
          <div class="tone-btns">
            <button type="button" class="tone-btn" data-tom="consultivo">Consultivo</button>
            <button type="button" class="tone-btn" data-tom="direto">Direto</button>
            <button type="button" class="tone-btn" data-tom="vip">VIP</button>
          </div>
        </div>
        <textarea class="msg-editor">${acao.mensagem_sugerida || ""}</textarea>
      </div>

      <div class="card-actions">
        <div class="card-actions-group">
          <button type="button" class="btn btn-primary btn-whatsapp">Abrir WhatsApp</button>
          <button type="button" class="btn btn-ghost btn-copiar">Copiar mensagem</button>
        </div>
        <div class="card-actions-group">
          <button type="button" class="btn btn-ghost btn-aprovar">Aprovar</button>
          <button type="button" class="btn btn-success btn-converter">Marcar Convertida</button>
          <button type="button" class="btn btn-danger btn-descartar">Descartar</button>
        </div>
      </div>
    `;

    const textarea = card.querySelector(".msg-editor");

    card.querySelectorAll(".tone-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        textarea.value = gerarMensagemPorTom(acao, btn.dataset.tom);
      });
    });

    textarea.addEventListener("change", async () => {
      try {
        await patchAcao(acao.id, { mensagem_sugerida: textarea.value });
      } catch (err) {
        mostrarStatus(err.message, "error");
      }
    });

    card.querySelector(".btn-copiar").addEventListener("click", async () => {
      await navigator.clipboard.writeText(textarea.value);
      mostrarStatus(`Mensagem de ${acao.cliente_nome} copiada para a área de transferência.`);
    });

    card.querySelector(".btn-whatsapp").addEventListener("click", async () => {
      const url = montarWhatsappUrl(acao.cliente_telefone, textarea.value);
      if (!url) {
        await navigator.clipboard.writeText(textarea.value);
        mostrarStatus(`${acao.cliente_nome} não possui telefone cadastrado. Mensagem copiada.`, "error");
        return;
      }
      if (acao.status === "pendente") {
        await patchAcao(acao.id, { status: "aprovada", mensagem_sugerida: textarea.value });
      }
      window.open(url, "_blank", "noopener,noreferrer");
    });

    card.querySelector(".btn-aprovar").addEventListener("click", () =>
      patchAcao(acao.id, { status: "aprovada", mensagem_sugerida: textarea.value }).catch((e) =>
        mostrarStatus(e.message, "error")
      )
    );

    card.querySelector(".btn-converter").addEventListener("click", () =>
      patchAcao(acao.id, { status: "convertida", mensagem_sugerida: textarea.value }).catch((e) =>
        mostrarStatus(e.message, "error")
      )
    );

    card.querySelector(".btn-descartar").addEventListener("click", () =>
      patchAcao(acao.id, { status: "descartada" }).catch((e) =>
        mostrarStatus(e.message, "error")
      )
    );

    els.listaAcoes.appendChild(card);
  }
}

els.csvFile.addEventListener("change", async () => {
  const file = els.csvFile.files[0];
  els.fileLabel.textContent = file
    ? `Arquivo selecionado: ${file.name}`
    : "Clique ou arraste sua planilha CSV ou Excel aqui";
  if (file) {
    const cols = await inspecionarCabecalhoArquivo(file);
    if (cols.length > 0) state.colunasDetectadas = cols;
  }
});

els.dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  els.dropzone.classList.add("dragover");
});

els.dropzone.addEventListener("dragleave", () => {
  els.dropzone.classList.remove("dragover");
});

els.dropzone.addEventListener("drop", async (e) => {
  e.preventDefault();
  els.dropzone.classList.remove("dragover");
  if (e.dataTransfer.files.length > 0) {
    els.csvFile.files = e.dataTransfer.files;
    const file = e.dataTransfer.files[0];
    els.fileLabel.textContent = `Arquivo selecionado: ${file.name}`;
    const cols = await inspecionarCabecalhoArquivo(file);
    if (cols.length > 0) state.colunasDetectadas = cols;
  }
});

async function enviarPlanilha(file, dias, margem, mapeamento = null) {
  const formData = new FormData();
  formData.append("file", file);

  const headers = {};
  if (mapeamento) {
    headers["X-Mapeamento-Colunas"] = JSON.stringify(mapeamento);
  }

  const res = await fetch(`/analisar?dias_inatividade=${dias}&margem_minima=${margem}`, {
    method: "POST",
    headers,
    body: formData,
  });

  const data = await res.json();

  if (res.status === 422 && data && data.code === "MAPEAMENTO_NECESSARIO") {
    if (Array.isArray(data.colunas_planilha) && data.colunas_planilha.length > 0) {
      state.colunasDetectadas = data.colunas_planilha;
    }
    const escolha = await pedirMapeamentoColunas(data.colunas_planilha, data.faltando);
    return enviarPlanilha(file, dias, margem, escolha);
  }

  if (!res.ok) {
    throw new Error(data.detail || "Erro ao analisar planilha.");
  }

  const colsResp = extrairColunasDaResposta(data);
  if (colsResp.length > 0) {
    state.colunasDetectadas = colsResp;
  }

  return data;
}

els.formAnalise.addEventListener("submit", async (e) => {
  e.preventDefault();
  const file = els.csvFile.files[0];
  if (!file) {
    mostrarStatus("Selecione um arquivo CSV ou Excel antes de processar.", "error");
    return;
  }

  const dias = Number(els.diasInatividade.value || 30);
  const margem = Number(els.margemMinima.value || 20) / 100;

  els.btnAnalisar.disabled = true;
  els.btnAnalisar.textContent = "Processando...";

  try {
    const data = await enviarPlanilha(file, dias, margem);
    mostrarStatus(
      `Lote #${data.lote_id} salvo com sucesso: ${data.total_clientes_risco} cliente(s) em risco (${formatBRL(data.valor_total_recuperavel)}).`
    );
    await carregarFila();
  } catch (err) {
    mostrarStatus(err.message, "error");
  } finally {
    els.btnAnalisar.disabled = false;
    els.btnAnalisar.textContent = "Processar e salvar fila";
  }
});

els.btnDashboard.addEventListener("click", abrirDashboardModal);
els.btnFecharDashboard.addEventListener("click", fecharDashboardModal);
els.dashboardModal.addEventListener("click", (e) => {
  if (e.target === els.dashboardModal) fecharDashboardModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !els.dashboardModal.classList.contains("hidden")) {
    fecharDashboardModal();
  }
});

els.statusTabs.addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;
  els.statusTabs.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
  btn.classList.add("active");
  state.filtroStatus = btn.dataset.status;
  renderizarLista();
});

els.buscaInput.addEventListener("input", () => {
  state.busca = els.buscaInput.value;
  renderizarLista();
});

els.ordenacaoSelect.addEventListener("change", () => {
  state.ordenacao = els.ordenacaoSelect.value;
  renderizarLista();
});

els.btnModeloCsv.addEventListener("click", () => {
  const linhas = [
    "id_pedido;data_compra;cliente_nome;cliente_telefone;produto;quantidade;preco_unitario;custo_unitario",
    "1001;2026-01-10;Mariana Silva;5591988887777;Plano Pro;1;199,90;95,00",
    "1002;2026-01-18;Carlos Andrade;5591977776666;Consultoria Setup;1;450,00;210,00",
    "1003;2026-02-25;Fernanda Lima;5591966665555;Plano Basico;2;79,90;40,00",
  ].join("\n");

  const blob = new Blob(["\uFEFF" + linhas], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "modelo_executadata.csv";
  a.click();
  URL.revokeObjectURL(url);
});

els.btnExportarCsv.addEventListener("click", () => {
  if (state.acoes.length === 0) {
    mostrarStatus("Não há ações na fila para exportar.", "error");
    return;
  }
  const cabecalho = "cliente_nome;cliente_telefone;status;score_rfm;dias_sem_comprar;produto_favorito;preco_original;desconto_pct;preco_oferta;margem_final_pct";
  const linhas = state.acoes.map((a) =>
    [
      a.cliente_nome,
      a.cliente_telefone || "",
      a.status,
      a.score_rfm,
      a.dias_sem_comprar,
      a.produto_favorito || "",
      Number(a.preco_original || 0).toFixed(2).replace(".", ","),
      Number(a.desconto_sugerido_pct || 0).toFixed(1).replace(".", ","),
      Number(a.preco_oferta || 0).toFixed(2).replace(".", ","),
      Number(a.margem_final_pct || 0).toFixed(1).replace(".", ","),
    ].join(";")
  );
  const blob = new Blob(["\uFEFF" + [cabecalho, ...linhas].join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "relatorio_retencao_executadata.csv";
  a.click();
  URL.revokeObjectURL(url);
});

els.btnLimparFila.addEventListener("click", async () => {
  if (!confirm("Deseja limpar todo o histórico e zerar a fila atual?")) return;
  try {
    const res = await fetch("/fila", { method: "DELETE" });
    if (!res.ok) throw new Error("Não foi possível limpar a fila.");
    mostrarStatus("Fila e histórico de lotes limpos com sucesso.");
    await carregarFila();
  } catch (err) {
    mostrarStatus(err.message, "error");
  }
});

carregarFila();
