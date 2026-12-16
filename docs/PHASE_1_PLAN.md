# UPI Sentinel — Phase 1: Project Planning

> Simulated UPI-style fraud detection prototype. **No** integration with NPCI, banks or live UPI.
> No real credentials, UPI PINs or OTPs are ever handled. All data is synthetic (PaySim + simulator).

---

## A. Phase objective
Fix the scope, architecture, data model, ML approach, API contract and build order **before** writing code,
so every later phase plugs into a design that already agrees with itself.

## B. Deliverables of this phase
1. Project explanation  2. System architecture  3. MVP vs advanced split  4. Folder structure
5. Database design  6. ML workflow  7. API architecture  8. Timeline  9. Dependencies  10. First-build checklist

---

## 1. What the project is

UPI Sentinel receives simulated payment transactions, scores each one for fraud risk, explains the score,
raises alerts for risky transactions and gives analysts tools to investigate and close them.

Flow of one transaction:

```
Simulator / API client
   → Express validates + stores txn (status: PENDING_ASSESSMENT)
   → computes behavioural features (velocity, amount vs user's history, new payee…)
   → calls FastAPI /predict (timeout 1.5 s)  → supervised prob + anomaly score + SHAP top features
   → rule engine scores the same txn
   → hybrid risk engine combines → riskScore 0–100, riskLevel LOW/MEDIUM/HIGH/CRITICAL
   → saves assessment (model version, timestamp, explanation) on the txn
   → HIGH/CRITICAL → Alert created
   → Socket.IO pushes txn + alert to dashboard
Analyst → reviews alert → opens Case → notes → disposition (CONFIRMED_FRAUD / FALSE_POSITIVE …)
```

Key distinction used everywhere in UI and analytics:
- **Predicted / flagged** = the engine's opinion (riskLevel ≥ HIGH).
- **Confirmed fraud** = an analyst closed a case with disposition `CONFIRMED_FRAUD`.

## 2. System architecture

```
                ┌──────────────────────────┐
                │ React + Vite + Tailwind  │  pages, charts (Recharts), socket.io-client
                └────────────┬─────────────┘
                     REST (JWT) │ WebSocket
                ┌────────────▼─────────────┐
                │ Node.js + Express        │  auth, RBAC, validation (Zod), business logic,
                │ + Socket.IO              │  rule engine, hybrid risk engine, alerts, cases, audit
                └──┬─────────┬─────────┬───┘
                   │         │         │ HTTP (timeout + retry-once + circuit breaker)
             ┌─────▼──┐ ┌────▼───┐ ┌───▼───────────────────┐
             │MongoDB │ │ Redis  │ │ FastAPI ML service     │  load joblib artefacts,
             └────────┘ └────────┘ │ XGBoost + IsolationForest│ preprocess, predict, SHAP
                                   └────────────────────────┘
```

| Component | Why it exists |
|---|---|
| React | Analyst/admin UI. Only talks to Express — never to ML or DB directly. |
| Express | Owns all business rules and authorisation. Single source of truth for decisions. |
| MongoDB | Document store; transactions with nested assessment fit naturally. |
| FastAPI | Python is where the ML ecosystem lives; isolated so a model crash cannot crash the API. Stateless: inference only. |
| Redis | (Phase 7) Socket.IO adapter for multi-instance broadcast, rate-limit store, per-user velocity counters. Not added in MVP — not needed with one instance. |
| Socket.IO | Push new txns/alerts to dashboards instead of polling. |

**ML-unavailable fallback (never "silently legitimate"):** if FastAPI times out or errors, the txn is
assessed with rules only, marked `assessment.mlStatus = "UNAVAILABLE"`, `riskLevel` is floored at `MEDIUM`
("needs review"), and a `MODEL_UNAVAILABLE` alert is raised. A circuit breaker stops hammering a dead service.

## 3. MVP vs advanced

| MVP (Phases 2–6) | Advanced (Phases 7–9) |
|---|---|
| JWT auth, bcrypt, roles ADMIN / ANALYST | Redis (Socket.IO adapter, rate-limit store, velocity cache) |
| Transaction simulator + create/list/filter/paginate/detail | Model drift monitoring (PSI on features & score distribution) |
| PaySim EDA, LR / DT / RF / XGBoost comparison | Graph analysis (sender↔receiver network, mule-ring detection) |
| Isolation Forest anomaly score | Load testing (k6), GitHub Actions CI |
| Rule engine + hybrid score + explanations | Docker Compose full stack, cloud deploy |
| SHAP top-feature explanation per prediction | Model retraining from analyst-confirmed labels |
| Alerts (auto-create, assign, status, notes, history) | |
| Cases (create, assign, notes, disposition, audit) | |
| Dashboard on real APIs, Socket.IO live feed | |
| Audit log, rate limiting (in-memory), secure errors | |

## 4. Folder structure

```
upi-sentinel/  (this folder)
├── README.md  PROJECT_STATUS.md  docker-compose.yml  .gitignore
├── docs/                  PHASE_1_PLAN.md, API.md, architecture diagrams
├── .github/workflows/     ci.yml
├── frontend/              React + Vite
│   └── src/
│       ├── api/           axios client + one module per resource
│       ├── components/    ui/ (Card, Badge, Table, Pagination), charts/, layout/ (Sidebar, Topbar)
│       ├── context/       AuthContext, SocketContext
│       ├── hooks/
│       ├── pages/         Login, Register, Dashboard, Transactions, TransactionDetail, FraudAnalysis,
│       │                  Alerts, Investigations, ModelAnalytics, Users, Settings, Simulator
│       ├── routes/        ProtectedRoute, RoleRoute
│       └── utils/         maskId, formatCurrency
├── backend/               Express
│   ├── src/
│   │   ├── config/        env (validated with Zod), db, logger
│   │   ├── models/        User, Transaction, Alert, FraudCase, AuditLog, ModelVersion, RiskConfig
│   │   ├── routes/  controllers/  validators/
│   │   ├── services/      mlClient, ruleEngine, riskEngine, featureBuilder, alertService, auditService
│   │   ├── middleware/    auth, requireRole, validate, rateLimit, errorHandler
│   │   ├── sockets/       index.js
│   │   ├── utils/         ApiError, asyncHandler
│   │   ├── app.js  server.js
│   ├── scripts/           seed.js (demo users, simulated txns)
│   └── tests/             unit/, integration/ (Jest + Supertest + mongodb-memory-server)
└── ml/
    ├── data/              raw/ (PaySim CSV, git-ignored), processed/
    ├── notebooks/         01_eda.ipynb, 02_features.ipynb, 03_models.ipynb
    ├── src/               features.py, train.py, evaluate.py, explain.py
    ├── artifacts/         v1.0.0/ model.joblib, iforest.joblib, preprocessor.joblib, metrics.json, feature_list.json
    ├── reports/           figures, model_comparison.md
    ├── service/           FastAPI: main.py, schemas.py, predictor.py, tests/
    └── requirements.txt
```

## 5. Database design (MongoDB / Mongoose)

All collections: `timestamps: true` (createdAt/updatedAt).

**users**
- `name` (req), `email` (req, unique, lowercase), `passwordHash` (req, `select:false`),
  `role` enum `ADMIN|ANALYST` (default ANALYST), `isActive` (default true), `lastLoginAt`
- Index: `email` unique. Registration creates ANALYST only; ADMIN is seeded or promoted by an admin.

**transactions**
- `txnRef` (req, unique, e.g. `TXN-…`), `senderVpa`, `receiverVpa` (req, synthetic `name@bank` strings),
  `amount` (req, >0, paise as integer to avoid float errors), `currency` 'INR',
  `type` enum `P2P|P2M|CASH_OUT|TRANSFER|PAYMENT`, `channel` enum `APP|QR|COLLECT`,
  `deviceId`, `location {city, lat, lng}` (optional), `initiatedAt` (req),
  `status` enum `PENDING_ASSESSMENT|ASSESSED|ASSESSMENT_FAILED`, `isSimulated` (default true), `createdBy → users`
- `features` {engineered values actually sent to the model — needed for reproducibility & drift}
- `assessment` { `fraudProbability`, `anomalyScore`, `ruleScore`, `riskScore` 0–100, `riskLevel`,
  `triggeredRules[]`, `explanation[] {feature, value, contribution}`, `modelVersion`, `mlStatus OK|UNAVAILABLE`,
  `assessedAt`, `latencyMs` }
- `label` { `outcome` UNKNOWN|CONFIRMED_FRAUD|LEGITIMATE, `source` CASE, `labelledAt` } — set when a case closes
- Indexes: `txnRef` unique; `{initiatedAt:-1}`; `{'assessment.riskLevel':1, initiatedAt:-1}`;
  `{senderVpa:1, initiatedAt:-1}` (velocity queries); `{amount:1}`.

**alerts**
- `transaction → transactions` (req, unique — one alert per txn), `type` enum `HIGH_RISK|MODEL_UNAVAILABLE|RULE_HIT`,
  `severity` LOW|MEDIUM|HIGH|CRITICAL, `status` OPEN|ACKNOWLEDGED|ESCALATED|RESOLVED|DISMISSED,
  `assignedTo → users`, `case → fraudcases`, `notes[] {author, text, at}`,
  `history[] {action, from, to, by, at}`
- Indexes: `{status:1, severity:-1, createdAt:-1}`, `{assignedTo:1, status:1}`.

**fraudcases**
- `caseRef` (unique), `title`, `alerts[] → alerts`, `transactions[] → transactions`,
  `assignedTo → users`, `createdBy → users`, `priority`, `status` OPEN|IN_PROGRESS|PENDING_REVIEW|CLOSED,
  `notes[]`, `findings`, `disposition` CONFIRMED_FRAUD|FALSE_POSITIVE|INCONCLUSIVE (req when CLOSED), `closedAt`
- Indexes: `caseRef` unique, `{status:1, assignedTo:1}`.

**auditlogs** (append-only — no update/delete routes)
- `actor → users`, `action` (e.g. `ALERT_STATUS_CHANGED`), `entityType`, `entityId`, `before`, `after`, `ip`, `requestId`
- Indexes: `{entityType:1, entityId:1, createdAt:-1}`, `{actor:1, createdAt:-1}`, TTL optional.

**modelversions**
- `version` (unique, semver), `algorithm`, `datasetInfo`, `trainedAt`, `featureList[]`, `threshold`,
  `metrics {precision, recall, f1, prAuc, rocAuc, confusionMatrix}` (copied from `metrics.json` — never typed by hand),
  `isActive` (only one true), `artifactPath`
- Index: `version` unique, partial unique on `{isActive:true}`.

**riskconfigs** (extra, justified): one active document of thresholds + rule weights so admins can tune them
without a redeploy; every change is audit-logged.

Relationships: Transaction 1–0..1 Alert; Case 1–N Alerts/Transactions; everything → User by ObjectId.
Redundancy avoided: alert does not copy txn amount/VPAs — it populates. UI masks VPAs (`ra****@okbank`).

## 6. ML workflow

1. **Understand PaySim** (6.3M rows; `step` = hour, types CASH_IN/CASH_OUT/DEBIT/PAYMENT/TRANSFER; fraud ≈0.13%,
   only in TRANSFER & CASH_OUT). It is synthetic mobile-money data, **not** UPI.
2. **Clean**: drop `isFlaggedFraud` (a rule output — leakage), check nulls/dupes.
   Known trap: `oldbalanceDest/newbalanceDest` balance columns are near-perfect leakers in PaySim; we test
   models with and without balance-error features and report both honestly.
3. **EDA**: class balance, fraud by type, amount distributions (log), fraud over `step`.
4. **Features** — only ones the live system can also compute for a simulated UPI txn:
   `log_amount`, `type`, `hour_of_day` (step % 24), sender's past txn count & mean amount (computed with
   **past-only** expanding windows), `amount_to_sender_mean`, `time_since_last_txn`, `is_new_receiver`.
   This shared feature list is the contract between training and FastAPI (`feature_list.json`).
5. **Split chronologically** by `step`: ~70% train / 15% validation / 15% test. No shuffling.
6. **Imbalance**: compare `class_weight`/`scale_pos_weight` vs SMOTE (SMOTE inside an imblearn Pipeline, train only).
7. **Models**: Logistic Regression (baseline) → Decision Tree → Random Forest → XGBoost.
8. **Tuning**: RandomizedSearch with `TimeSeriesSplit` on train; select by **PR-AUC** on validation.
9. **Threshold**: pick on validation (e.g. max F1 or a recall target), then report once on test.
10. **Metrics**: precision, recall, F1, PR-AUC, ROC-AUC, confusion matrix — accuracy is not used for selection.
11. **Isolation Forest** fitted on legitimate training rows → anomaly score.
12. **SHAP** TreeExplainer: global summary plot + per-prediction top-5 contributions.
13. **Save** under `artifacts/vX.Y.Z/` with `metrics.json`, feature list, threshold, data hash.

**Hybrid score (initial, configurable, validated on test set before claiming anything):**
`riskScore = 100 × (0.6·p_fraud + 0.2·anomaly_norm + 0.2·rule_norm)`; levels LOW <30, MEDIUM 30–60, HIGH 60–85, CRITICAL ≥85.
Rules are context signals (velocity burst, new receiver + amount far above sender's own average, night-time
burst, many distinct receivers) — **a large amount alone never makes a transaction HIGH**.

## 7. API architecture

Base `/api`, JSON, JWT `Authorization: Bearer`. Uniform envelope:
`{ success: true, data, meta? }` / `{ success: false, error: { code, message, details? } }`.
Errors: 400 VALIDATION_ERROR, 401 UNAUTHENTICATED, 403 FORBIDDEN, 404 NOT_FOUND, 409 CONFLICT,
429 RATE_LIMITED, 503 ML_UNAVAILABLE (only for `/fraud/predict`), 500 INTERNAL (no stack traces).

| Method & path | Role | Notes |
|---|---|---|
| POST /auth/register | public | {name,email,password} → ANALYST; strict rate limit |
| POST /auth/login | public | → {token, user}; rate limit 5/min/IP |
| GET /auth/me | any | |
| POST /transactions | any | create + assess synchronously |
| POST /transactions/simulate | any (added) | {count, scenario: normal/velocity/mule} bulk synthetic |
| GET /transactions | any | `page, limit≤100, sort, from, to, minAmount, maxAmount, riskLevel, q` |
| GET /transactions/:id | any | |
| GET /transactions/:id/analysis | any | assessment + SHAP + sender history |
| POST /fraud/predict | any | dry-run score, not saved |
| GET /fraud/analytics | any | flagged vs confirmed, rule hit counts |
| GET /alerts, /alerts/:id | any | filters status/severity/assignee |
| PATCH /alerts/:id | analyst/admin | {status?, assignedTo?, note?} — valid transitions only |
| POST/GET /cases, GET/PATCH /cases/:id | analyst/admin | closing requires disposition |
| GET /analytics/overview, /trends, /risk-distribution, /model-performance | any | |
| GET /model/versions, /model/performance | any | |
| GET/PATCH /users (added) | ADMIN | list, change role, deactivate |
| GET/PUT /settings/risk (added) | GET any / PUT ADMIN | thresholds + weights |
| GET /audit-logs (added) | ADMIN | |

FastAPI (internal only): `GET /health`, `GET /model/info`, `POST /predict`, `POST /predict/batch`.
Full per-endpoint request/response examples will be written to `docs/API.md` during Phase 5.

## 8. Timeline (part-time, ~2–3 h/day)

| Week | Phase |
|---|---|
| 1 | P1 planning, P2 environment |
| 2–3 | P3 dataset & ML (longest, most interview value) |
| 3 | P4 FastAPI service |
| 4–5 | P5 backend |
| 6–7 | P6 frontend |
| 8 | P7 real-time, Redis, drift, graph |
| 9 | P8 security & tests |
| 10 | P9 Docker/deploy, P10 docs/demo |

## 9. Dependencies

Detected on this machine: Node v24.15, Python 3.14.4, Git 2.54, Docker 29.5. MongoDB not installed natively
→ we run MongoDB (and later Redis) in Docker.
**Python 3.14 risk:** XGBoost/SHAP/imbalanced-learn wheels may lag; plan is a **Python 3.12** venv for `ml/`.

- frontend: react, react-dom, react-router-dom, axios, recharts, socket.io-client, tailwindcss, @tailwindcss/vite, lucide-react
- backend: express, mongoose, jsonwebtoken, bcrypt, zod, socket.io, helmet, cors, express-rate-limit, pino, dotenv;
  dev: jest, supertest, mongodb-memory-server, nodemon, eslint
- ml: pandas, numpy, scikit-learn, xgboost, imbalanced-learn, shap, matplotlib, seaborn, joblib, jupyter
- ml service: fastapi, uvicorn, pydantic, pytest, httpx
- infra (later): redis, @socket.io/redis-adapter, ioredis, k6, GitHub Actions
- Data: Kaggle account to download PaySim (~470 MB CSV) — you download it manually.

## 10. First-build checklist (Phase 2)
- [ ] `git init`, `.gitignore` (node_modules, .env, ml/data/raw, venvs, artifacts large files)
- [ ] `frontend/` Vite React + Tailwind runs on :5173
- [ ] `backend/` Express skeleton with `/api/health`, env validation, Mongo connection
- [ ] MongoDB via `docker compose up mongo` on :27017
- [ ] `ml/` Python 3.12 venv + requirements, FastAPI `/health` on :8000
- [ ] `.env.example` files for each service
- [ ] PaySim CSV placed at `ml/data/raw/paysim.csv`
