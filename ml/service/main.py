"""UPI Sentinel ML inference service (internal — only the Express backend should call it).

Env:
  MODEL_VERSION   artefact folder under ml/artifacts (default v1.2.0)
  MODEL_DIR       full path override (used by tests)
  ML_API_KEY      if set, requests must send header X-Internal-Key with this value
"""
import hmac
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse

from src.config import ARTIFACTS_DIR

from .predictor import ModelBundle
from .schemas import BatchRequest, BatchResponse, Prediction, TransactionFeatures

log = logging.getLogger("ml-service")
state: dict = {"bundle": None, "error": None}


def model_dir() -> Path:
    return Path(os.getenv("MODEL_DIR") or ARTIFACTS_DIR / os.getenv("MODEL_VERSION", "v1.2.0"))


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        state["bundle"] = ModelBundle(model_dir())
        log.info("Loaded model %s", state["bundle"].version)
    except Exception as e:  # keep serving /health so the backend can see WHY it is unavailable
        state["error"] = str(e)
        log.error("Model load failed: %s", e)
    yield


# Interactive docs are handy locally but advertise the internal API surface; off when ML_ENV=production.
_docs = os.getenv("ML_ENV", "development") != "production"
app = FastAPI(title="UPI Sentinel ML Service", version="0.2.0", lifespan=lifespan,
              docs_url="/docs" if _docs else None, redoc_url=None, openapi_url="/openapi.json" if _docs else None)


def require_key(x_internal_key: str | None = Header(default=None)):
    expected = os.getenv("ML_API_KEY")
    if expected and not (x_internal_key and hmac.compare_digest(x_internal_key, expected)):
        raise HTTPException(status_code=401, detail="Invalid internal key")


def bundle() -> ModelBundle:
    if state["bundle"] is None:
        raise HTTPException(status_code=503, detail=f"Model not loaded: {state['error']}")
    return state["bundle"]


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.exception("Unhandled error on %s", request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal error"})


@app.get("/health")
def health() -> dict:
    b = state["bundle"]
    return {"status": "ok" if b else "degraded", "service": "upi-sentinel-ml", "model_loaded": b is not None,
            "model_version": b.version if b else None, "error": state["error"]}


@app.get("/model/info", dependencies=[Depends(require_key)])
def model_info() -> dict:
    return bundle().info()


def _run(rows: list[dict], explain: str = "always") -> list[dict]:
    try:
        return bundle().predict(rows, explain)
    except ValueError as e:  # e.g. balance features missing for a with_balance model
        raise HTTPException(status_code=422, detail=str(e)) from e


@app.get("/model/reference", dependencies=[Depends(require_key)])
def model_reference() -> dict:
    """Training-time feature/score distributions for drift monitoring (written by `python -m src.reference`)."""
    path = bundle().dir / "reference.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"No reference distribution for {bundle().version}; run python -m src.reference")
    import json
    return json.loads(path.read_text())


@app.post("/predict", response_model=Prediction, dependencies=[Depends(require_key)])
def predict(txn: TransactionFeatures, explain: Literal["always", "auto"] = "always") -> dict:
    return _run([txn.model_dump()], explain)[0]


@app.post("/predict/batch", response_model=BatchResponse, dependencies=[Depends(require_key)])
def predict_batch(req: BatchRequest) -> dict:
    return {"predictions": _run([t.model_dump() for t in req.transactions])}
