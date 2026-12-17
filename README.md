# UPI Sentinel — Intelligent Transaction Risk & Fraud Detection Platform

A **simulated** UPI-style fraud detection prototype: hybrid risk engine (rules + XGBoost + Isolation Forest),
SHAP explanations, alerting, case investigation and a real-time analyst dashboard.

> Not connected to NPCI, any bank or live UPI. All data is synthetic (PaySim dataset + built-in simulator).
> The system never handles real credentials, UPI PINs or OTPs.

**Stack:** React · Vite · Tailwind · Express · MongoDB · Socket.IO · FastAPI · scikit-learn · XGBoost · SHAP · Redis · Docker

## Repository layout
| Folder | What | Port |
|---|---|---|
| `frontend/` | React + Vite + Tailwind | 5173 |
| `backend/` | Express API + MongoDB | 5000 |
| `ml/` | Training code + FastAPI inference service (Python 3.12) | 8000 |
| `docs/` | Planning, API docs, diagrams | |

## Prerequisites
Node 20+, Python 3.12, MongoDB 7+ running on `127.0.0.1:27017` (native service, or `docker compose up -d mongo`).

## Setup (first time)
```powershell
cd backend;  npm install; copy .env.example .env   # then set JWT_SECRET
cd ../frontend; npm install; copy .env.example .env
cd ../ml; py -3.12 -m venv .venv; .venv\Scripts\pip install -r requirements.txt
```

## Run (three terminals)
```powershell
cd backend;  npm run dev
cd ml;       .venv\Scripts\python -m uvicorn service.main:app --reload --port 8000
cd frontend; npm run dev
```
Open http://localhost:5173 and sign in with the demo accounts from `backend/.env` (after `npm run seed`).

## ML pipeline (Phase 3)
Put the PaySim CSV at `ml/data/raw/paysim.csv` ([Kaggle](https://www.kaggle.com/datasets/ealaxi/paysim1)), then from `ml/`:
```powershell
.venv\Scripts\python -m src.eda                                                # EDA figures + summary -> reports/paysim/eda
.venv\Scripts\python -m src.train --version v1.1.0 --feature-set behavioural_no_type  # active model
.venv\Scripts\python -m src.train --version v1.0.0 --feature-set behavioural    # earlier model (P2P false positives)
.venv\Scripts\python -m src.train --version v1.0.0-balance --feature-set with_balance   # comparison only
```
Outputs: `ml/artifacts/<version>/` (model.joblib, iforest.joblib, metadata.json, metrics.json) and
`ml/reports/<version>/` (model_comparison.md, PR curves, confusion matrix, SHAP plots).
Smoke test without PaySim (FAKE data, metrics meaningless): `python -m src.make_sample` then
`python -m src.train --data data/sample/paysim_synthetic_sample.csv --version smoke-synthetic --n-iter 2`.

## ML service (Phase 4)
```powershell
cd ml; $env:MODEL_VERSION="v1.1.0"; .venv\Scripts\python -m uvicorn service.main:app --port 8000
```
Endpoints: `GET /health`, `GET /model/info`, `POST /predict`, `POST /predict/batch` — docs at http://127.0.0.1:8000/docs.
Set `ML_API_KEY` to require header `X-Internal-Key`.

## Backend (Phase 5)
```powershell
cd backend; npm run seed      # demo ADMIN/ANALYST from SEED_* in backend/.env, risk config, model registry
npm run dev                   # http://localhost:5000/api
```
API reference: [docs/API.md](docs/API.md). Demo credentials live only in your local `backend/.env`.

## Tests
```powershell
cd backend; npm test   # needs local MongoDB (uses database upi_sentinel_test)
cd ml; .venv\Scripts\python -m pytest -q tests service/tests
```

## Status
See [PROJECT_STATUS.md](PROJECT_STATUS.md) and the plan in [docs/PHASE_1_PLAN.md](docs/PHASE_1_PLAN.md).


## Real-time, drift and network analysis (Phase 7)
- Live updates use Socket.IO on the backend port; the header shows **LIVE** when connected. New HIGH/CRITICAL alerts pop a toast.
- Optional Redis: set `REDIS_URL=redis://127.0.0.1:6379` in `backend/.env` for multi-instance broadcast and shared rate limits.
- Drift monitoring needs the training reference once per model version:
  ```powershell
  cd ml; .venv\Scripts\python -m src.reference --version v1.1.0
  ```
  Then see **Model Analytics → Drift monitoring (PSI)**.
- **Network Analysis** lists fan-in / fan-out hubs; click one to see its payment graph.


## Tests, security and load testing (Phase 8)
```powershell
cd backend; npm test          # 45 tests
cd frontend; npm test         # 7 tests
cd ml; .venv\Scripts\python -m pytest -q
```
Load test (local only; uses a separate DB and disables rate limits for that process):
```powershell
cd ml; .venv\Scripts\python -m uvicorn service.main:app --port 8000 --workers 4
cd backend; $env:MONGO_URI="mongodb://127.0.0.1:27017/upi_sentinel_load"; $env:RATE_LIMIT_DISABLED="true"; node src/server.js
cd backend; node loadtest/run.js
```
Findings and measured results: [docs/SECURITY_AND_TESTING.md](docs/SECURITY_AND_TESTING.md).


## Docker & CI (Phase 9)
```powershell
copy .env.docker.example .env      # fill in secrets
docker compose up -d --build       # app on http://localhost:8080
docker compose run --rm backend node scripts/seed.js
docker compose run --rm backend node scripts/registerModels.js v1.1.0
```
The model is mounted from `ml/artifacts` (not baked into the image). CI: `.github/workflows/ci.yml`.
Full guide and production checklist: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
