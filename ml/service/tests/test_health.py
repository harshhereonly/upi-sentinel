import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

SMOKE = Path(__file__).resolve().parents[2] / "artifacts" / "smoke-synthetic"
VALID = {
    "type": "TRANSFER", "log_amount": 12.5, "hour_of_day": 3, "sender_prev_txn_count": 0,
    "sender_prev_mean_amount_log": 0, "amount_to_sender_mean": -1, "hours_since_sender_last_txn": -1,
    "is_new_receiver_for_sender": 1, "receiver_prev_in_count": 0, "receiver_prev_in_amount_log": 0,
}


def client(model_dir, key=None):
    os.environ["MODEL_DIR"] = str(model_dir)
    os.environ.pop("ML_API_KEY", None)
    if key:
        os.environ["ML_API_KEY"] = key
    from service.main import app, state
    state.update(bundle=None, error=None)
    return TestClient(app)


def test_health_degraded_when_model_missing(tmp_path):
    with client(tmp_path / "nope") as c:
        body = c.get("/health").json()
        assert body["model_loaded"] is False and body["status"] == "degraded"
        assert c.post("/predict", json=VALID).status_code == 503  # never a silent "legit"


needs_model = pytest.mark.skipif(not SMOKE.exists(), reason="run `python -m src.make_sample` + smoke training first")


@needs_model
def test_predict_returns_score_and_explanation():
    with client(SMOKE) as c:
        r = c.post("/predict", json=VALID)
        assert r.status_code == 200, r.text
        p = r.json()
        assert 0 <= p["fraud_probability"] <= 1 and 0 <= p["anomaly_score"] <= 1
        assert len(p["top_features"]) == 5 and p["model_version"] == "smoke-synthetic"


@needs_model
def test_auto_explain_skips_shap_only_below_threshold():
    with client(SMOKE) as c:
        full = c.post("/predict", json=VALID).json()
        auto = c.post("/predict?explain=auto", json=VALID).json()
        assert auto["fraud_probability"] == full["fraud_probability"]
        flagged = full["fraud_probability"] >= full["threshold_high_recall"]
        assert auto["top_features"] == (full["top_features"] if flagged else [])


@needs_model
def test_validation_rejects_bad_input():
    with client(SMOKE) as c:
        assert c.post("/predict", json={**VALID, "hour_of_day": 25}).status_code == 422
        assert c.post("/predict", json={**VALID, "type": "UPI_PIN"}).status_code == 422
        assert c.post("/predict", json={**VALID, "extra": 1}).status_code == 422


@needs_model
def test_batch_and_api_key():
    with client(SMOKE, key="secret") as c:
        assert c.post("/predict", json=VALID).status_code == 401
        r = c.post("/predict/batch", json={"transactions": [VALID, VALID]}, headers={"X-Internal-Key": "secret"})
        assert r.status_code == 200 and len(r.json()["predictions"]) == 2
