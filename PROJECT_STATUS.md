# Project Status

## Completed phases
- Phase 1 — Project planning (docs/PHASE_1_PLAN.md)
- Phase 2 — Development environment (verified 2026-12-16)

## Current phase
- Phase 3 — Dataset & ML: **code complete, real training NOT yet run** (PaySim CSV not downloaded).
  Pipeline verified end-to-end only on a FAKE synthetic sample; no real metrics exist yet.

## Files created (Phase 3)
- ml/src/config.py — paths, split fractions, UTF-8 console fix
- ml/src/data.py — load + validate PaySim columns, clean (dedupe, amount>0, drop isFlaggedFraud), file hash
- ml/src/eda.py — EDA figures + computed summary (incl. balance-column leakage probe)
- ml/src/features.py — past-only behavioural features, optional balance features, chronological split by step
- ml/src/evaluate.py — PR/ROC/F1/confusion, validation-only threshold selection, plots
- ml/src/explain.py — SHAP global report + per-row helper (for Phase 4)
- ml/src/train.py — LR / DT / RF / XGBoost / XGBoost+SMOTE, RandomizedSearch + TimeSeriesSplit,
  select by val PR-AUC, test once, Isolation Forest, SHAP, versioned artefacts
- ml/src/make_sample.py — FAKE PaySim-shaped data for smoke tests only
- ml/tests/test_features.py — leakage test (features unchanged when future rows removed), split test

## Files modified
- .gitignore (sample data, smoke artefacts), README.md, PROJECT_STATUS.md

## Dependencies installed
- System: MongoDB Server 9.0.9 (service "MongoDB"), Python 3.12.10
- backend: express, mongoose, dotenv, zod, helmet, cors, pino, pino-http; dev: nodemon, jest, supertest
- frontend: react, react-router-dom, axios, recharts, socket.io-client, lucide-react, tailwindcss, @tailwindcss/vite
- ml (.venv py3.12): pandas, numpy, scikit-learn 1.10, xgboost 3.4.1, imbalanced-learn, shap 0.54.1, matplotlib,
  seaborn, joblib, jupyter, fastapi, uvicorn, pydantic, pytest, httpx

## Known issues
- PaySim CSV missing → run `python -m src.eda` and `python -m src.train` once it is at ml/data/raw/paysim.csv
- PaySim senders mostly transact once, so sender-history features may be weak; EDA will confirm
- Training down-samples legit TRAIN rows (default 10%) → raw probabilities are inflated; thresholds are chosen
  on untouched validation data, and the risk engine must use thresholds, not raw probability
- MongoDB listens on 127.0.0.1 only → use 127.0.0.1 in MONGO_URI
- Project is inside OneDrive (sync may lock node_modules/.venv)

## Next steps
- Download PaySim, run EDA + both feature-set trainings, review reports, pick v1.0.0
- Phase 4: FastAPI loads artefacts, /predict with SHAP top features + anomaly score
