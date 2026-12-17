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

## Current phase
- Awaiting decision on the P2P false-positive issue (see Known issues), then Phase 6 — Frontend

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
- **Domain shift (important):** UPI P2P is mapped to PaySim TRANSFER. In PaySim, TRANSFER to a never-seen receiver is the
  simulator's fraud pattern, so ordinary P2P payments to new contacts score ~0.98. Measured on simulated 'normal' traffic:
  35% flagged HIGH on an empty DB, falling to 7% after ~450 transactions of history. Needs an ML-side decision.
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
- Decide P2P domain-shift fix, then Phase 6: React layout, auth pages, dashboard, transactions, alerts, cases, model analytics
