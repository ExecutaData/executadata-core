
# ExecutaData (`executadata-core`)

Motor inteligente de **detecção de churn (risco de evasão de clientes)** e **cálculo de desconto seguro**, com cálculo de margem de lucro líquida, sugestão de oferta, mensagem de reativação, endpoint HTTP em **FastAPI** e **aplicação web** para upload de dados e visualização da fila de ações.

---

## Sumário

1. [Visão Geral e Arquitetura](#visão-geral-e-arquitetura)
2. [Estrutura do Repositório](#estrutura-do-repositório)
3. [Como Funciona a Análise de Churn e Desconto Seguro](#como-funciona-a-análise-de-churn-e-desconto-seguro)
4. [Dados de Entrada (CSV) e Parâmetros](#dados-de-entrada-csv-e-parâmetros)
5. [Configuração do Ambiente e Dependências](#configuração-do-ambiente-e-dependências)
6. [Executando a API (FastAPI + Uvicorn)](#executando-a-api-fastapi--uvicorn)
7. [Referência dos Endpoints e Exemplo de Resposta](#referência-dos-endpoints-e-exemplo-de-resposta)
8. [Executando a Aplicação Web](#executando-a-aplicação-web)
9. [Configuração Recomendada do VS Code (Pylance)](#configuração-recomendada-do-vs-code-pylance)
10. [Fluxo de Trabalho com Git e GitHub](#fluxo-de-trabalho-com-git-e-github)
11. [Solução de Problemas Comuns (FAQ)](#solução-de-problemas-comuns-faq)

---

## Visão Geral e Arquitetura

O **ExecutaData** ajuda negócios a identificarem clientes inativos com maior potencial de recuperação sem comprometer a saúde financeira da operação. Em vez de aplicar descontos genéricos que corroem o lucro, o sistema avalia a inatividade e o impacto na margem antes de sugerir uma oferta.

### Camadas do Sistema

* **Motor de Análise (`engine/src/churn_detector.py`):** função `analisar_churn(df, dias_inatividade=..., margem_minima=...)` que processa um `pandas.DataFrame`, identifica clientes inativos acima do limite configurado, calcula o desconto seguro respeitando a margem mínima exigida, estima o valor recuperável e gera explicação e mensagem sugerida de abordagem.
* **API Backend (`engine/main.py`):** aplicação **FastAPI** servida via **Uvicorn**, com CORS habilitado, verificação de saúde (`GET /health`), endpoint principal de análise via upload de CSV (`POST /analisar`) e documentação interativa automática em `/docs` (Swagger UI).
* **Camada Web (`[PREENCHER CAMINHO DA PASTA WEB, EX.: web/ ou frontend/]`):** interface web para envio do arquivo CSV, ajuste dos parâmetros de análise e visualização da fila de cards de ação/reativação.
* **Datasets de Exemplo (`datasets/`):** bases fictícias para testes locais e validação de regras, como `datasets/vendas_ficticias.csv`.

---

## Estrutura do Repositório

```text
executadata-core/
├── .vscode/
│   └── settings.json              # Configuração opcional de caminhos para o Pylance
├── datasets/
│   └── vendas_ficticias.csv       # Base CSV fictícia para testes locais
├── engine/
│   ├── main.py                    # Aplicação FastAPI (GET /health e POST /analisar)
│   ├── requirements.txt           # Dependências Python congeladas do ambiente
│   └── src/
│       └── churn_detector.py      # Lógica central de detecção de churn e desconto seguro
├── [PREENCHER PASTA WEB]/         # Aplicação web (ex.: frontend / web)
└── README.md                      # Documentação principal do projeto
```

---

## Como Funciona a Análise de Churn e Desconto Seguro

A função `analisar_churn` recebe um `DataFrame` de vendas/pedidos e os parâmetros de controle para produzir um resumo executivo e uma lista estruturada de ações (`acoes`):

1. **Identificação de inatividade:** compara a data de referência / última compra de cada cliente contra o limite definido em `dias_inatividade`. Clientes sem compras há um número de dias igual ou superior ao limiar são sinalizados como em risco de churn.
2. **Avaliação de margem e desconto seguro:** calcula ou estima a margem do item/pedido (quando não há coluna explícita de custo, o motor aplica margem estimada padrão — ex.: `40.0%` — e registra isso no campo `explicacao`) e determina um `desconto_sugerido_pct` tal que a `margem_final_pct` após o desconto permaneça igual ou superior a `margem_minima`.
3. **Cálculo de preço promocional e valor recuperável:**
   * Calcula `preco_oferta` a partir de `preco_original` e `desconto_sugerido_pct`.
   * Consolida `total_clientes_risco` e `valor_total_recuperavel` no payload de resposta.
4. **Geração de contexto e mensagem:** monta `explicacao` (detalhando dias de inatividade, margem original/estimada, desconto aplicado e margem final resultante) e `mensagem_sugerida` pronta para apoio comercial/atendimento (com campos opcionais como `cliente_telefone` e `whatsapp_url` quando aplicáveis).

---

## Dados de Entrada (CSV) e Parâmetros

### Arquivo de Entrada (`file`)

* Deve ser um arquivo **`.csv` válido e não vazio**.
* Utilize `datasets/vendas_ficticias.csv` para testes rápidos locais.
* `[PREENCHER COLUNAS OBRIGATÓRIAS E OPCIONAIS DO CSV, EX.: cliente_id/cliente_nome, data_compra, produto, valor/preco, custo_opcional, telefone_opcional]`

### Query Parameters do `POST /analisar`

| Parâmetro           | Tipo      | Padrão  | Validação / Regras   | Descrição                                                                                                                                                                                               |
| :------------------- | :-------- | :------- | :--------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dias_inatividade` | `int`   | `45`   | `>= 1`               | Quantidade mínima de dias sem comprar para considerar o cliente em risco de churn. Em bases com datas recentes (como `vendas_ficticias.csv`), use um valor menor (ex.: `15`) para retornar clientes. |
| `margem_minima`    | `float` | `0.20` | `>= 0.0` e `< 1.0` | Margem mínima líquida desejada após o desconto (ex.: `0.20` equivale a `20%`).                                                                                                                     |

---

## Configuração do Ambiente e Dependências

Os comandos abaixo consideram **Windows (PowerShell)** a partir da raiz do projeto (`executadata-core`). Em Linux/macOS, a ativação do ambiente virtual é `source .venv/bin/activate`.

### 1. Criar e ativar o ambiente virtual (`.venv`)

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

Quando ativado, o prompt do terminal exibirá `(.venv)`.

### 2. Instalar as dependências

Se já houver um `engine/requirements.txt` no repositório, instale a partir dele:

```powershell
pip install -r engine/requirements.txt
```

Para instalar ou atualizar os pacotes essenciais da API (FastAPI, Uvicorn e suporte a upload de arquivos via `multipart/form-data`) e salvar o `requirements.txt`:

```powershell
pip install fastapi uvicorn python-multipart
pip freeze > engine/requirements.txt
```

> **Nota:** Certifique-se de que `pandas` (e demais dependências usadas por `engine/src/churn_detector.py`) também estejam instaladas no mesmo `.venv`. `[PREENCHER SE HOUVER OUTRAS LIBS NO ENGINE]`

---

## Executando a API (FastAPI + Uvicorn)

Com o ambiente virtual (`.venv`) ativo e na **raiz do projeto (`executadata-core`)**, suba o servidor com reload automático:

```powershell
uvicorn engine.main:app --reload
```

Saída esperada no terminal:

```text
INFO:     Uvicorn running on [http://127.0.0.1:8000](http://127.0.0.1:8000) (Press CTRL+C to quit)
INFO:     Started reloader process [...] using StatReload
INFO:     Started server process [...]
INFO:     Waiting for application startup.
INFO:     Application startup complete.
```

> **Importante:** Mantenha esse terminal aberto enquanto testa a API ou usa a aplicação web. Para encerrar o servidor, pressione `CTRL + C`.

### Testando no Navegador via Swagger UI (`/docs`)

1. Acesse **`http://127.0.0.1:8000/docs`** no navegador.
2. Expanda **`POST /analisar`** e clique em **Try it out**.
3. Preencha os parâmetros desejados (ex.: `dias_inatividade = 15`, `margem_minima = 0.2`).
4. Em `file`, clique em **Escolher arquivo** e selecione `datasets/vendas_ficticias.csv`.
5. Clique em **Execute** e insira o **Response body** com status **`200`**.

---

## Referência dos Endpoints e Exemplo de Resposta

### `GET /health`

Verifica se o serviço está no ar.

* **Resposta (`200 OK`):**
  ```json
  {
    "status": "ok"
  }
  ```

### `POST /analisar`

Recebe um arquivo `.csv` via `multipart/form-data` e os query parameters `dias_inatividade` e `margem_minima`.

* **Códigos de status tratados:**

  * `200 OK`: análise concluída com sucesso.
  * `400 Bad Request`: arquivo sem extensão `.csv`, CSV vazio ou erro ao ler/processar o CSV.
  * `422 Unprocessable Entity`: erro de validação de dados/regras levantado pela análise (`ValueError`) ou parâmetros inválidos na requisição.
* **Exemplo de resposta (`200 OK` com `datasets/vendas_ficticias.csv`, `dias_inatividade=15`, `margem_minima=0.2`):**

```json
{
  "data_referencia": "2026-02-25",
  "total_clientes_risco": 4,
  "valor_total_recuperavel": 688.25,
  "acoes": [
    {
      "cliente_nome": "C002",
      "cliente_telefone": null,
      "dias_sem_comprar": 42,
      "produto_favorito": "Plano Basico",
      "preco_original": 79.9,
      "desconto_sugerido_pct": 15,
      "preco_oferta": 67.92,
      "margem_final_pct": 29.4,
      "explicacao": "Inativo há 42 dias. Margem original de 40.0% (estimada, sem coluna de custo) permite 15% de desconto mantendo 29.4% de lucro líquido.",
      "mensagem_sugerida": "Olá C002! Faz 42 dias desde seu último pedido conosco. Liberamos 15% OFF exclusivo no seu item favorito (Plano Basico), de R$ 79.90 por R$ 67.92. Quer que eu separe uma unidade?",
      "whatsapp_url": null
    }
  ]
}
```

---

## Executando a Aplicação Web

`[PREENCHER COMANDOS EXATOS DA APLICAÇÃO WEB, EX.:]`

1. Entre na pasta da aplicação web:
   ```powershell
   cd [PASTA_WEB]
   ```
2. Instale dependências e inicie o servidor de desenvolvimento:
   ```powershell
   [PREENCHER COMANDO DE INSTALAÇÃO, EX.: npm install]
   [PREENCHER COMANDO DE START, EX.: npm run dev]
   ```
3. Abra a URL exibida no terminal e aponte a aplicação web para `http://127.0.0.1:8000` (o backend já possui CORS liberado para facilitar o desenvolvimento local).

---

## Configuração Recomendada do VS Code (Pylance)

Se o VS Code exibir avisos de `reportMissingImports` para `fastapi` ou `churn_detector` mesmo com o Uvicorn rodando bem no terminal:

1. Pressione `Ctrl + Shift + P` -> **`Python: Select Interpreter`** e escolha o interpretador do **`.venv`**.
2. Crie ou edite `.vscode/settings.json` na raiz do projeto com:

```json
{
  "python.analysis.extraPaths": [
    "./engine/src"
  ]
}
```

3. Se necessário, execute **`Python: Restart Language Server`** pela paleta de comandos.

---

## Fluxo de Trabalho com Git e GitHub

1. Atualize a `main` local antes de iniciar uma nova tarefa:
   ```powershell
   git checkout main
   git pull origin main
   ```
2. Crie uma branch descritiva a partir da `main`:
   ```powershell
   git checkout -b feat/nome-da-feature
   ```
3. Faça commits pequenos e claros, envie para o remoto e abra um **Pull Request** para `main`:
   ```powershell
   git add .
   git commit -m "tipo(escopo): descrição curta da mudança"
   git push -u origin feat/nome-da-feature
   ```

---

## Solução de Problemas Comuns (FAQ)

* **Acessar `http://127.0.0.1:8000/` retorna `{"detail":"Not Found"}` (`404`):**
  Isso é esperado. A rota raiz `/` não está definida em `engine/main.py`. Use `http://127.0.0.1:8000/docs` para a interface interativa, `http://127.0.0.1:8000/health` para checagem de saúde ou `POST http://127.0.0.1:8000/analisar`.
* **`No module named 'fastapi'` ou `No module named 'uvicorn'` ao rodar `uvicorn`:**
  Verifique se o ambiente virtual `.venv` está ativo (`(.venv)` no prompt) e instale com `pip install -r engine/requirements.txt`.
* **A análise retorna `total_clientes_risco: 0` em um CSV de teste:**
  O valor padrão de `dias_inatividade` é `45`. Se as datas do CSV forem mais recentes que isso, teste reduzindo o parâmetro (ex.: `dias_inatividade=15`).
