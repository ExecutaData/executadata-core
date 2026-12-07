from io import BytesIO
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
import pandas as pd

from churn_detector import analisar_churn

app = FastAPI(title="ExecutaData Churn API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/analisar")
async def post_analisar(
    file: UploadFile = File(...),
    dias_inatividade: int = Query(default=45, ge=1, le=3650),
    margem_minima: float = Query(default=0.20, ge=0.0, le=0.95),
) -> dict:
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Envia um ficheiro .csv válido.")

    conteudo = await file.read()
    try:
        df = pd.read_csv(BytesIO(conteudo))
        return analisar_churn(
            df,
            dias_inatividade=dias_inatividade,
            margem_minima=margem_minima,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Erro ao processar CSV: {exc}") from exc