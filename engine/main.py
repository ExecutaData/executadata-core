from io import BytesIO
from pathlib import Path
import sys

from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
import pandas as pd

SRC_DIR = Path(__file__).resolve().parent / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.append(str(SRC_DIR))

from churn_detector import analisar_churn  # noqa: E402

app = FastAPI(
    title="ExecutaData Engine API",
    description="API para detecção de churn e cálculo de desconto seguro.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check():
    return {"status": "ok"}


@app.post("/analisar")
async def post_analisar(
    file: UploadFile = File(...),
    dias_inatividade: int = Query(default=45, ge=1),
    margem_minima: float = Query(default=0.20, ge=0.0, lt=1.0),
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Envie um arquivo .csv válido.")

    try:
        conteudo = await file.read()
        df = pd.read_csv(BytesIO(conteudo))
        if df.empty:
            raise HTTPException(status_code=400, detail="O arquivo CSV está vazio.")
        return analisar_churn(
            df,
            dias_inatividade=dias_inatividade,
            margem_minima=margem_minima,
        )
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Erro ao processar CSV: {exc}")