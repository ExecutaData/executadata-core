from contextlib import asynccontextmanager
import json
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from engine.database import (
    atualizar_acao,
    init_db,
    limpar_fila,
    listar_fila,
    salvar_lote_e_acoes,
)
from engine.normalizador import (
    ColunasNaoMapeadasError,
    colunas_detectadas_ctx,
    mapeamento_ctx,
    normalizar_csv_bytes,
)
from engine.src.churn_detector import analisar_churn

BASE_DIR = Path(__file__).resolve().parent.parent
WEB_DIR = BASE_DIR / "web"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(title="ExecutaData Core API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def _ed_map_mw(request: Request, call_next):
    raw_map = request.headers.get("X-Mapeamento-Colunas")
    token = mapeamento_ctx.set(json.loads(raw_map) if raw_map else None)
    try:
        return await call_next(request)
    finally:
        mapeamento_ctx.reset(token)


@app.exception_handler(ColunasNaoMapeadasError)
async def _ed_map_err(request: Request, exc: ColunasNaoMapeadasError):
    return JSONResponse(
        status_code=422,
        content={
            "code": "MAPEAMENTO_NECESSARIO",
            "detail": str(exc),
            "colunas_planilha": exc.colunas_planilha,
            "faltando": exc.faltando,
        },
    )


class AcaoPatch(BaseModel):
    status: str | None = None
    mensagem_sugerida: str | None = None


@app.get("/health")
def health_check():
    return {"status": "ok"}


@app.post("/analisar")
async def analisar_planilha(
    file: UploadFile = File(...),
    dias_inatividade: int = Query(default=30, ge=1, le=3650),
    margem_minima: float = Query(default=0.20, ge=0.0, le=0.95),
):
    if not file.filename or not file.filename.lower().endswith((".csv", ".xlsx", ".xls")):
        raise HTTPException(status_code=400, detail="Envie um arquivo .csv ou .xlsx válido.")

    cols_capturadas: list[str] = []
    ctx_token = colunas_detectadas_ctx.set(cols_capturadas)
    try:
        conteudo = normalizar_csv_bytes(await file.read())
        resultado = analisar_churn(
            dados=conteudo,
            dias_inatividade=dias_inatividade,
            margem_minima=margem_minima,
        )
    except ColunasNaoMapeadasError:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        colunas_detectadas_ctx.reset(ctx_token)

    return salvar_lote_e_acoes(
        arquivo_nome=file.filename,
        dias_inatividade=dias_inatividade,
        margem_minima=margem_minima,
        resultado=resultado,
        colunas_detectadas=cols_capturadas,
    )


@app.get("/fila")
def obter_fila(status: str | None = None, lote_id: int | None = None):
    return listar_fila(status=status, lote_id=lote_id)


@app.patch("/acoes/{acao_id}")
def alterar_acao(acao_id: int, payload: AcaoPatch):
    try:
        atualizada = atualizar_acao(
            acao_id=acao_id,
            status=payload.status,
            mensagem_sugerida=payload.mensagem_sugerida,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not atualizada:
        raise HTTPException(status_code=404, detail="Ação não encontrada.")
    return {"ok": True, "acao": atualizada}


@app.delete("/fila")
def resetar_fila():
    limpar_fila()
    return {"ok": True, **listar_fila()}


@app.get("/")
def servir_index():
    return FileResponse(WEB_DIR / "index.html")


app.mount("/", StaticFiles(directory=str(WEB_DIR), html=True), name="web")