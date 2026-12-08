
# ExecutaData — Motor de Retenção Inteligente & Proteção de Margem

Aplicação web local e API para identificação de clientes inativos (churn), priorização por **Score RFM** (Recência, Frequência e Valor Monetário) e geração de ofertas seguras com proteção automática da margem líquida mínima.

## Funcionalidades

- **Leitor Tolerante de Planilhas (`.csv`):** detecta automaticamente separador (`,` ou `;`), encoding (`UTF-8` ou `Latin-1`), valores monetários em formato brasileiro (`R$ 1.250,90`) e datas (`dd/mm/aaaa` ou `aaaa-mm-dd`).
- **Proteção de Margem Líquida:** calcula o desconto máximo seguro (até 15%, em degraus de 5%) garantindo que o lucro líquido final nunca fique abaixo da `margem_minima` configurada.
- **Priorização RFM:** ordena a fila de abordagem cruzando valor histórico gasto, frequência de pedidos e dias de inatividade.
- **Persistência em SQLite (`data/executadata.db`):** salva lotes e status de cada oportunidade (`pendente`, `aprovada`, `convertida`, `descartada`) com métricas de potencial em fila vs. receita convertida real.
- **Disparo Operacional:** mensagens editáveis por tom (Consultivo, Direto, VIP), cópia rápida e abertura direta no WhatsApp Web.

## Estrutura do Projeto

```text
executadata-core/
├── datasets/               # Bases de exemplo para testes
├── engine/
│   ├── src/
│   │   └── churn_detector.py   # Parser tolerante, cálculo de margem e Score RFM
│   ├── tests/
│   │   └── test_churn.py       # Suíte de testes automatizados (pytest)
│   ├── database.py             # Persistência SQLite (lotes e ações)
│   └── main.py                 # Servidor unificado FastAPI (API + Frontend)
└── web/
    ├── index.html
    ├── styles.css
    ├── app.js
    └── ExecutaData_Gateway_Escuro.png
```
