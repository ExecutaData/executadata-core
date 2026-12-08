from engine.normalizador import normalizar_csv_bytes
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from engine.database import (
    atualizar_acao,
    init_db,
    limpar_fila,
    listar_fila,
    salvar_lote_e_acoes,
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
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Envie um arquivo .csv válido.")

    conteudo = normalizar_csv_bytes(await file.read())
    try:
        resultado = analisar_churn(
            dados=conteudo,
            dias_inatividade=dias_inatividade,
            margem_minima=margem_minima,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return salvar_lote_e_acoes(
        arquivo_nome=file.filename,
        dias_inatividade=dias_inatividade,
        margem_minima=margem_minima,
        resultado=resultado,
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
import json as _json
from fastapi import Request as _Req
from fastapi.responses import JSONResponse as _JSONResp
from engine.normalizador import ColunasNaoMapeadasError, mapeamento_ctx

@app.middleware("http")
async def _ed_map_mw(request: _Req, call_next):
    raw_map = request.headers.get("X-Mapeamento-Colunas")
    token = mapeamento_ctx.set(_json.loads(raw_map) if raw_map else None)
    try:
        return await call_next(request)
    finally:
        mapeamento_ctx.reset(token)

@app.exception_handler(ColunasNaoMapeadasError)
async def _ed_map_err(request: _Req, exc: ColunasNaoMapeadasError):
    return _JSONResp(status_code=422, content={"code": "MAPEAMENTO_NECESSARIO", "detail": str(exc), "colunas_planilha": exc.colunas_planilha, "faltando": exc.faltando})
