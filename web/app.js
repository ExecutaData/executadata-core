const state = {
  acoes: [],
  totais: null,
  ultimoLote: null,
  filtroStatus: "",
  busca: "",
  ordenacao: "rfm",
};

const els = {
  formAnalise: document.getElementById("formAnalise"),
  csvFile: document.getElementById("csvFile"),
  dropzone: document.getElementById("dropzone"),
  fileLabel: document.getElementById("fileLabel"),
  diasInatividade: document.getElementById("diasInatividade"),
  margemMinima: document.getElementById("margemMinima"),
  btnAnalisar: document.getElementById("btnAnalisar"),
  btnModeloCsv: document.getElementById("btnModeloCsv"),
  btnExportarCsv: document.getElementById("btnExportarCsv"),
  btnLimparFila: document.getElementById("btnLimparFila"),
  statusBar: document.getElementById("statusBar"),
  kpiPotencialValor: document.getElementById("kpiPotencialValor"),
  kpiPotencialQtd: document.getElementById("kpiPotencialQtd"),
  kpiConvertidoValor: document.getElementById("kpiConvertidoValor"),
  kpiConvertidoQtd: document.getElementById("kpiConvertidoQtd"),
  kpiDescontoMargem: document.getElementById("kpiDescontoMargem"),
  kpiUltimoLote: document.getElementById("kpiUltimoLote"),
  kpiDataRef: document.getElementById("kpiDataRef"),
  statusTabs: document.getElementById("statusTabs"),
  buscaInput: document.getElementById("buscaInput"),
  ordenacaoSelect: document.getElementById("ordenacaoSelect"),
  listaAcoes: document.getElementById("listaAcoes"),
};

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
  els.kpiPotencialValor.textContent = formatBRL(potencialValor);
  els.kpiPotencialQtd.textContent = `${potencialQtd} cliente(s) aguardando conversão`;

  els.kpiConvertidoValor.textContent = formatBRL(t.convertida?.valor || 0);
  els.kpiConvertidoQtd.textContent = `${t.convertida?.qtd || 0} venda(s) recuperadas`;

  const ativas = state.acoes.filter((a) => a.status !== "descartada");
  if (ativas.length > 0) {
    const mediaDesc = ativas.reduce((acc, a) => acc + Number(a.desconto_sugerido_pct || 0), 0) / ativas.length;
    const mediaMargem = ativas.reduce((acc, a) => acc + Number(a.margem_final_pct || 0), 0) / ativas.length;
    els.kpiDescontoMargem.textContent = `${mediaDesc.toFixed(1)}% / ${mediaMargem.toFixed(1)}%`;
  } else {
    els.kpiDescontoMargem.textContent = "0% / 0%";
  }

  if (state.ultimoLote) {
    els.kpiUltimoLote.textContent = state.ultimoLote.arquivo_nome;
    els.kpiDataRef.textContent = `Referência: ${state.ultimoLote.data_referencia || "—"}`;
  } else {
    els.kpiUltimoLote.textContent = "Nenhum lote";
    els.kpiDataRef.textContent = "Data de referência: —";
  }
}

function obterAcoesFiltradas() {
  const termo = state.busca.trim().toLowerCase();
  const filtradas = state.acoes.filter((acao) => {
    if (state.filtroStatus && acao.status !== state.filtroStatus) return false;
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

els.csvFile.addEventListener("change", () => {
  const file = els.csvFile.files[0];
  els.fileLabel.textContent = file ? `Arquivo selecionado: ${file.name}` : "Clique ou arraste sua planilha CSV aqui";
});

els.dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  els.dropzone.classList.add("dragover");
});

els.dropzone.addEventListener("dragleave", () => {
  els.dropzone.classList.remove("dragover");
});

els.dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  els.dropzone.classList.remove("dragover");
  if (e.dataTransfer.files.length > 0) {
    els.csvFile.files = e.dataTransfer.files;
    els.fileLabel.textContent = `Arquivo selecionado: ${e.dataTransfer.files[0].name}`;
  }
});

els.formAnalise.addEventListener("submit", async (e) => {
  e.preventDefault();
  const file = els.csvFile.files[0];
  if (!file) {
    mostrarStatus("Selecione um arquivo CSV antes de processar.", "error");
    return;
  }

  const dias = Number(els.diasInatividade.value || 30);
  const margem = Number(els.margemMinima.value || 20) / 100;

  const formData = new FormData();
  formData.append("file", file);

  els.btnAnalisar.disabled = true;
  els.btnAnalisar.textContent = "Processando...";

  try {
    const res = await fetch(`/analisar?dias_inatividade=${dias}&margem_minima=${margem}`, {
      method: "POST",
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || "Erro ao analisar planilha.");
    }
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