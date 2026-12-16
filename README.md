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
Open http://localhost:5173 — the page should show "Backend OK · DB connected".

## Tests
```powershell
cd backend; npm test
cd ml; .venv\Scripts\python -m pytest -q service/tests
```

## Status
See [PROJECT_STATUS.md](PROJECT_STATUS.md) and the plan in [docs/PHASE_1_PLAN.md](docs/PHASE_1_PLAN.md).
