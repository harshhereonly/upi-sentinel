"""UPI Sentinel ML inference service.

Stateless: loads trained artefacts at startup and serves predictions to the Express backend.
Phase 2 exposes only /health; prediction endpoints are added in Phase 4.
"""
from fastapi import FastAPI

app = FastAPI(title="UPI Sentinel ML Service", version="0.1.0")


@app.get("/health")
def health() -> dict:
    # model_loaded becomes true once Phase 4 loads artefacts from ml/artifacts/
    return {"status": "ok", "service": "upi-sentinel-ml", "model_loaded": False}
