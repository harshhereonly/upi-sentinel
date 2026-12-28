# Project Status

## Completed phases
- Phase 1 — Project planning (docs/PHASE_1_PLAN.md)
- Phase 2 — Development environment (verified 2026-12-16)

- Phase 3 — Dataset & ML: trained on full PaySim (6,362,620 rows) on 2026-12-17.
  v1.0.0 (behavioural, deployable): XGBoost, test PR-AUC 0.5693, ROC-AUC 0.9750; at val-max-F1 threshold
  precision 0.7992 / recall 0.3803 / F1 0.5153. v1.0.0-balance (comparison only): ~perfect (PR-AUC 0.9999) —
  balance columns leak the PaySim fraud mechanism; not deployable. See ml/reports/<version>/model_comparison.md.
- Phase 4 — ML service: FastAPI /health, /model/info, /predict, /predict/batch; SHAP top-5; anomaly score;
  optional X-Internal-Key; 503 when model missing. Verified with v1.0.0 and 7 pytest tests.

- Phase 5 — Backend (2026-12-17): auth/RBAC, 7 collections, feature builder, ML client (timeout + circuit breaker),
  rule engine, hybrid risk engine, alerts, cases, analytics, model registry, risk settings, audit log, simulator.
  25 Vitest tests pass (unit + integration on local Mongo test DB with a stub ML service). Live run with real
  v1.0.0 model: 468 simulated transactions scored, ~56 ms each.

- Domain-shift fix (2026-12-17): v1.1.0 trained without `type` (random forest, test PR-AUC 0.369 vs 0.569 for v1.0.0).
  Same simulated traffic (440 normal txns) on fresh DBs: HIGH false positives 65 (v1.0.0) -> 0 (v1.1.0).
  Risk engine gained configurable rule floors (>=50 -> MEDIUM, >=85 -> HIGH). v1.1.0 is the active model.
- Phase 6 — Frontend: 12 pages wired to real APIs, verified in browser (dashboard, monitoring, detail with SHAP,
  alert -> case -> CONFIRMED_FRAUD workflow, model analytics, fraud analysis, simulator, users, settings + audit log).

- Phase 7 — Real-time & advanced (2026-12-17):
  - Socket.IO with JWT handshake; live dashboard/alerts/transactions/cases, LIVE indicator, toasts for new alerts
    (verified in browser: simulating 2 night payments raised 2 toasts and updated KPIs without reload)
  - Optional Redis (REDIS_URL): Socket.IO Redis adapter + shared rate-limit store; in-memory when unset.
    NOT yet exercised against a real Redis (Docker Desktop engine did not start on this machine) — Phase 9 compose will test it.
  - Drift monitoring: training reference distributions (ml/src/reference.py → reference.json), PSI per input and score,
    panel on Model Analytics with train-vs-live histograms
  - Network analysis page: fan-in / fan-out hubs + ego-network graph (SVG) per account
  - Backend tests: 33 passing (adds socket auth/push, PSI unit, network endpoints)

- Phase 8 — Security & testing (2026-12-17): see docs/SECURITY_AND_TESTING.md
  - Fixed: login timing enumeration; sockets outliving token expiry / user disable; ML /docs exposed; ML n_jobs=-1
    oversubscription under load. Added production config guards.
  - Tests: backend 45, frontend 7, ML 7 — all passing. npm audit / pip-audit: 0 known vulnerabilities.
  - Load test: ML service saturates at ~45–50 scored txns/s on this laptop; above that, safe rules-only fallback.

- Phase 9 — Containers & CI (2026-12-17):
  - Dockerfiles: ml (python 3.12-slim, non-root, model mounted read-only), backend (node 24-slim, non-root),
    frontend (multi-stage → nginx with /api + /socket.io proxy). docker-compose: mongo, redis, ml, backend, web
    with healthchecks; only web publishes a port; required secrets enforced by compose.
  - GitHub Actions CI: ML (synthetic smoke model + pytest), backend (tests vs Mongo service + audit),
    frontend (lint, tests, build, audit), docker (compose validation + image builds).
  - Verified: compose file validates; production mode verified natively (ML docs 404, ML key enforced (401 without),
    backend refuses to start without ML_API_KEY, full chain healthy); CI ML steps rehearsed locally.
  - NOT verified: images not built / stack not run — Docker Desktop engine fails to start on this machine.
    CI has not run yet (repo not pushed to GitHub). Nothing deployed.

- Phase 10 — Final delivery (2026-12-17):
  - README rewritten as the project front page (features, measured ML results, quick start, Docker, tests, limitations)
  - docs/ARCHITECTURE.md: system, scoring sequence, predicted-vs-confirmed lifecycle, ML pipeline, data model (Mermaid)
  - docs/screenshots: 11 captures of the running app (synthetic data, masked VPAs)
  - docs/INTERVIEW_NOTES.md: resume bullets, pitch, Q&A — all figures as measured
  - Fixed while capturing: Network page put a full unmasked VPA in the search box; graph labels clipped
  - Final check: backend 45, frontend 7, ML 7 tests passing; build OK; no secrets in tracked files or history

- Docker (2026-12-19): Verified 2026-12-19: all 5 containers build and report healthy; through nginx on :8080 — login, ML scoring (3/3 night-payee txns HIGH with mlStatus OK), Socket.IO events (3/3 received), Redis connected and holding rate-limit counters, SPA routes served.
  Docker Desktop had been crashing on start because of stale Unix-socket files in %LOCALAPPDATA%\Docker\run and
  %LOCALAPPDATA%\docker-secrets-engine that Windows could not delete; those folders were moved aside.

- Limitations pass (2026-12-28): model v1.2.0 (anomaly detector refitted; AUC 0.13 -> 0.94 on simulated traffic), on-demand SHAP,
  4xx no longer opens the ML circuit breaker, bearer tokens redacted from logs, single-container demo image + render.yaml.

- Live demo (2026-12-28): https://upi-sentinel-live.onrender.com (static frontend) with the backend at https://upi-sentinel-sq1k.onrender.com
  (Render free plan, deploys automatically from main).

## Current phase
- All 10 phases complete. Open items below need the user (Docker engine, GitHub, license choice).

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

## Files created (Phase 4)
- ml/service/predictor.py, ml/service/schemas.py, ml/service/main.py (rewritten), ml/service/tests/test_health.py

## Files created (Phase 5)
- backend/src/models: constants, User, Transaction, Alert, FraudCase, AuditLog, ModelVersion, RiskConfig
- backend/src/services: auditService, eventBus, riskConfigService, featureBuilder, mlClient, ruleEngine, riskEngine,
  assessmentService, alertService, simulator, analyticsService
- backend/src/routes: auth, transactions, fraud, alerts, cases, analytics, model, users, settings, audit (+ health updated)
- backend/src/{controllers,validators,middleware,utils}: auth/transaction controllers, zod validators, auth/validate/rateLimit, helpers
- backend/scripts: seed.js, registerModels.js; backend/vitest.config.mjs; backend/tests (unit + integration + helpers)
- docs/API.md

## Files created (Phase 6)
- frontend/src/api/endpoints.js, context/AuthContext.jsx, hooks/useApi.js, utils/format.js, routes/ProtectedRoute.jsx
- frontend/src/components: ui/index.jsx (Card, Button, Field, Badge, Table, Pagination, KPI…), ui/Timeline.jsx,
  charts/theme.js, layout/AppLayout.jsx
- frontend/src/pages: AuthPages (Login/Register), Dashboard, Transactions, TransactionDetail, Alerts, Investigations
  (list + CaseDetail), FraudAnalysis, ModelAnalytics, Simulator, Users, Settings

## Files modified
- .gitignore (sample data, smoke artefacts), README.md, PROJECT_STATUS.md

## Dependencies installed
- System: MongoDB Server 9.0.9 (service "MongoDB"), Python 3.12.10
- backend: express 5, mongoose, dotenv, zod, helmet, cors, pino, pino-http, jsonwebtoken, bcrypt, express-rate-limit;
  dev: nodemon, vitest, supertest
- frontend: react, react-router-dom, axios, recharts, socket.io-client, lucide-react, tailwindcss, @tailwindcss/vite
- ml (.venv py3.12): pandas, numpy, scikit-learn 1.10, xgboost 3.4.1, imbalanced-learn, shap 0.54.1, matplotlib,
  seaborn, joblib, jupyter, fastapi, uvicorn, pydantic, pytest, httpx

## Known issues
- Scoring throughput limited by the ML service (~45–50/s here); register endpoint reveals existing emails (409)
- Domain shift (resolved by v1.1.0): v1.0.0 learned "TRANSFER = suspicious" from PaySim and flagged ~15–35% of normal P2P.
  v1.1.0 trades offline PR-AUC (0.569 -> 0.369) for no HIGH false positives on simulated normal traffic.
- Drift is SIGNIFICANT on most inputs (trained on PaySim, not UPI). Real fix = retrain on representative data; not done.
  (Earlier note that the anomaly score 'saturates near 1.0' was wrong: 45/320 hit the cap; the real fault was inverted ranking.)
- With v1.1.0, a fan-out burst alone (single rule) stays LOW by design; velocity+fan-out reaches MEDIUM (no alert)
- Simulator 'normal' scenario is unrealistically busy (40 users), so FAN_OUT fires on ~5–15% of it (MEDIUM, no alert)
- Transaction 'Model inputs' panel shows `type` even though v1.1.0 ignores it (the backend always computes it)
- Unknown /api routes return 401 (not 404) to anonymous callers — routes are hidden behind auth by design
- Jest replaced by Vitest: Jest's VM sandbox breaks the MongoDB 7.9 driver handshake with MongoDB 9 servers
- Rate limiting uses an in-memory store (single instance only) until Redis in Phase 7
- PaySim senders almost never repeat (9,298 of 6.35M) → sender-history features carry little signal in training
- Behavioural model recall is modest at the high-precision threshold; risk engine must combine rules + anomaly
- Fraud share differs a lot across splits (val 570 vs test 3,997 frauds) → validation-chosen thresholds are noisy
- sklearn 1.10 FutureWarning: LogisticRegression `C` deprecated in favour of `alpha` (harmless for now)
- SHAP contributions are in log-odds units (XGBoost margin), not probability points
- PaySim senders mostly transact once, so sender-history features may be weak; EDA will confirm
- Training down-samples legit TRAIN rows (default 10%) → raw probabilities are inflated; thresholds are chosen
  on untouched validation data, and the risk engine must use thresholds, not raw probability
- MongoDB listens on 127.0.0.1 only → use 127.0.0.1 in MONGO_URI
- Project is inside OneDrive (sync may lock node_modules/.venv)

## Next steps
- Push to GitHub to run CI
- Optional: lazy SHAP for LOW scores (throughput), retrain on representative data (drift)
