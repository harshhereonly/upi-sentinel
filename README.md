# UPI Sentinel — Intelligent Transaction Risk & Fraud Detection Platform

A full-stack **simulated** fraud-analytics prototype for UPI-style payments: a hybrid risk engine (behavioural rules +
a machine-learning model + anomaly detection) that scores each transaction with an explanation, raises alerts, and lets analysts
investigate them as cases. A live dashboard, drift monitoring and payment-network analysis sit on top.

> **Simulation only.** Not connected to NPCI, any bank or live UPI. All data is synthetic: the model is trained on the public
> PaySim dataset (simulated mobile money) and live traffic comes from a built-in simulator with fictional VPAs
> (`@simbank`, `@demopay`, `@testupi`). The system never handles real credentials, UPI PINs or OTPs.

**Stack:** React 19 · Vite · Tailwind v4 · Recharts · Express 5 · MongoDB · Socket.IO · Redis (optional) ·
FastAPI · scikit-learn · XGBoost · SHAP · Vitest · pytest · Docker · GitHub Actions

![Dashboard](docs/screenshots/01-dashboard.png)

**Live demo:** https://upi-sentinel-live.onrender.com (the page opens at once; the free backend behind it may need a minute or two to wake up, and its data resets on restart).
Register with any made-up email to look around.

## What it does

| Area | Details |
|---|---|
| **Risk scoring** | Every transaction gets behavioural features computed only from *earlier* transactions, six rules, an ML fraud probability and an Isolation-Forest anomaly score, combined into a 0–100 score and LOW / MEDIUM / HIGH / CRITICAL |
| **Explainability** | Per-transaction SHAP contributions, the triggered rules with reasons, and the exact model inputs |
| **Fail-safe** | ML timeout (1.5 s) + circuit breaker. If the model is unavailable the engine scores rules-only, never below MEDIUM, and raises a `MODEL_UNAVAILABLE` alert. A failure is **never** silently treated as legitimate |
| **Investigation** | Alerts → cases → closed with a disposition. Only a closed case sets *confirmed* fraud; dashboards keep **predicted** and **confirmed** separate |
| **Real-time** | Socket.IO pushes new transactions, alerts and case changes; toasts for new high-risk alerts |
| **Drift monitoring** | PSI of every model input and score: live traffic vs the training distribution |
| **Network analysis** | Fan-in (possible mule) and fan-out hubs, plus an ego graph for any account |
| **Admin** | Roles (ADMIN / ANALYST), versioned risk-engine settings, full audit log, model registry |

| | |
|---|---|
| ![Transaction detail](docs/screenshots/03-transaction-detail.png) | ![Network analysis](docs/screenshots/07-network.png) |
| ![Alerts](docs/screenshots/04-alerts.png) | ![Model analytics](docs/screenshots/08-model-analytics.png) |

More: [all screenshots](docs/screenshots) · [architecture diagrams](docs/ARCHITECTURE.md) · [API reference](docs/API.md)

## Architecture

```mermaid
flowchart LR
  user([Analyst browser]) --> web[React SPA]
  web -->|REST /api| api[Express API]
  web <-->|Socket.IO| api
  api -->|features| ml[FastAPI ML service<br/>model + Isolation Forest + SHAP]
  api --> db[(MongoDB)]
  api -.-> redis[(Redis, optional)]
  sim[[Simulator]] --> api
```
Hybrid score = `100 × (0.6·ML + 0.15·anomaly + 0.25·rules/100)`. The ML probability is mapped through two
thresholds chosen on validation data. Rule floors: two or more rules force at least MEDIUM; three or more independent patterns force at least HIGH.
All weights and cut-offs can be changed in Settings, and every change is audit-logged. Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Machine learning — measured results

Dataset: PaySim, 6,362,620 rows, 8,213 fraud (**0.13%**). The split is chronological: train ≤ step 322, validation ≤ 377, test after.
The model is selected by **validation PR-AUC** (accuracy is meaningless at 0.13% fraud), thresholds are chosen on validation, and the test set is used once.

| Model | Features | Test PR-AUC | Test ROC-AUC | Precision / Recall @ max-F1 threshold | Status |
|---|---|---|---|---|---|
| `v1.2.0` Random Forest | same classifier as v1.1.0; anomaly detector refitted on simulated traffic | 0.369 | 0.909 | 0.64 / 0.27 | **active** |
| `v1.1.0` Random Forest | behavioural, **no transaction type** | 0.369 | 0.909 | 0.64 / 0.27 | superseded |
| `v1.0.0` XGBoost | behavioural + type | 0.569 | 0.975 | 0.80 / 0.38 | retired |
| `v1.0.0-balance` RF | + balance columns | ≈1.0 | ≈1.0 | — | **rejected: leakage** |

Why the "worse" model is active:
- **v1.0.0 learned a PaySim shortcut.** PaySim fraud only happens in TRANSFER and CASH_OUT, so it learned "TRANSFER means suspicious". UPI P2P payments map to TRANSFER, so on identical simulated normal traffic v1.0.0 flagged **65 of 440** as HIGH; v1.1.0 flagged **0**, while still flagging all 4 night payments to new payees. That traffic was daytime only: over a simulated 72 hours, v1.1.0 marks 7 of 480 normal payments HIGH and v1.2.0 marks 1, with about 37% at MEDIUM (no alert).
- **The near-perfect balance model was rejected.** PaySim's balance columns encode how the simulator generates fraud, which is leakage, not a usable signal.
- **Two thresholds are kept.** At the high-recall threshold (recall 0.83) precision is only 2.4%. That threshold is used to raise risk, not to auto-block.

Full reports: `ml/reports/v1.1.0/` (comparison table, PR curves, confusion matrix, SHAP plots) and `ml/reports/paysim/eda/`.

## Quick start (local, Windows / PowerShell)

Prerequisites: Node 20+, Python 3.12, MongoDB 7+ on `127.0.0.1:27017`.

```powershell
cd backend;  npm install; copy .env.example .env    # set JWT_SECRET and the SEED_* demo accounts
cd ..\frontend; npm install; copy .env.example .env
cd ..\ml; py -3.12 -m venv .venv; .venv\Scripts\pip install -r requirements.txt
```

Train the model. Download `PS_20174392719_1491204439457_log.csv` from Kaggle (PaySim) to `ml/data/raw/paysim.csv`, then:
```powershell
cd ml
.venv\Scripts\python -m src.train --version v1.1.0 --feature-set behavioural_no_type
.venv\Scripts\python -m src.reference --version v1.1.0      # training distribution for drift monitoring
```
The active `v1.2.0` is included in the repo. To rebuild it from v1.1.0:
```powershell
cd backend; node scripts/exportNormalFeatures.js normal.json
cd ..\ml; .venv\Scripts\python -m src.refit_anomaly --base v1.1.0 --version v1.2.0 --normal ..\backend\normal.json
```
To check that the pipeline works without the real dataset, run `python -m src.make_sample` (FAKE data, meaningless scores).

Run it in three terminals:
```powershell
cd ml;       .venv\Scripts\python -m uvicorn service.main:app --port 8000 --workers 2
cd backend;  npm run seed; npm run register-models -- v1.2.0; npm run dev
cd frontend; npm run dev
```
Open http://localhost:5173. Then open **Simulator**, generate some normal traffic, and try the `mule`, `velocity` and `night_new_payee` scenarios.

### Demo accounts
`npm run seed` creates an ADMIN and an ANALYST from the `SEED_*` values **you** put in `backend/.env`. No passwords
are in the repository. Self-registration always creates an ANALYST; only an admin can promote users.

## Docker

```powershell
copy .env.docker.example .env      # fill in JWT_SECRET, ML_API_KEY, demo passwords
docker compose up -d --build       # mongo, redis, ml, backend, web → http://localhost:8080
docker compose run --rm backend node scripts/seed.js
docker compose run --rm backend node scripts/registerModels.js v1.2.0
```
The trained model is mounted read-only from `ml/artifacts`, not baked into the image. Deployment guide and production
checklist: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Tests & quality

| Suite | Tests | Command |
|---|---|---|
| Backend: API, risk engine, workflows, security, sockets | 48 | `cd backend; npm test` |
| Frontend: masking, formatting, UI states, sleeping server | 9 | `cd frontend; npm test` |
| ML: leakage checks + inference service | 8 | `cd ml; .venv\Scripts\python -m pytest -q` |

CI (`.github/workflows/ci.yml`) runs all three suites, plus lint, dependency audits and Docker image builds.
[Security review and load test](docs/SECURITY_AND_TESTING.md): the measured bottleneck is ML scoring (~45–50 transactions/s on
a 12-thread laptop). Above that, transactions fall back safely to rules-only.

## Repository layout

| Path | Contents |
|---|---|
| `frontend/` | React SPA (12 pages), Socket.IO client, nginx config for Docker |
| `backend/` | Express API, risk engine, rules, simulator, drift and network services, tests, load test |
| `ml/src/` | Data loading, EDA, leak-free features, training, evaluation, SHAP, drift reference |
| `ml/service/` | FastAPI inference service |
| `docs/` | Plan, architecture, API, security and testing, deployment, screenshots, interview notes |

## Honest limitations

- **Domain gap:** the model is trained on PaySim (simulated mobile money), not UPI. Drift monitoring shows significant PSI
  on almost every input against simulated UPI traffic. The real fix is retraining on representative labelled data.
- **Anomaly score:** the PaySim-fitted detector ranked simulated attacks as *less* unusual than normal traffic (AUC 0.13). v1.2.0 refits it on
  simulated normal traffic (AUC 0.94 on a separate simulated run). That adapts it to the simulator; it says nothing about real UPI.
- **Precision:** offline precision at the high-recall threshold is low (2.4%). The system is designed to prioritise alerts for human review, not to auto-block.
- **Demo hosting:** the live demo runs on a free instance with very little CPU. When several people score payments at once, some fall back to rules-only.
- **Account enumeration:** `register` reveals whether an email already exists; email verification is out of scope.

See [PROJECT_STATUS.md](PROJECT_STATUS.md) for the phase-by-phase log.

## License & data
Code: [MIT](LICENSE). PaySim: E. A. Lopez-Rojas et al., via Kaggle —
see the dataset page for its license. The dataset is not redistributed in this repository.
