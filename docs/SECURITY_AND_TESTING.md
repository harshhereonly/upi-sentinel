# Security review & test report (Phase 8, 2026-12-17)

All numbers below were measured on the development laptop (12 logical CPUs, Windows 11, MongoDB 9 local,
single Node process, ML service with 4 uvicorn workers). They are not capacity claims for any other environment.

## Security review (OWASP API Top 10 oriented)

| Area | Status | Evidence |
|---|---|---|
| Broken auth | JWT HS256 only (`alg` pinned), 8 h expiry, user + role re-read from DB on every request | tests: forged / `alg:none` / expired tokens → 401; analyst token claiming ADMIN → 403 |
| Account enumeration | Same error body for unknown email and wrong password; **fixed:** unknown email now still runs bcrypt (timing leak) | `security.test.js` |
| Known limitation | `POST /auth/register` returns 409 for an existing email (enumerable). Acceptable for a demo; production would send a verification email instead | — |
| Brute force | `/auth/*` 10 req / 15 min / IP; API 600 / 15 min; simulator 10 / min. Redis-backed when `REDIS_URL` is set | — |
| Object / function level authz | `requireRole` on admin routes; admins cannot change their own role/status | `auth.test.js` |
| Mass assignment | Every body schema is zod `.strict()`; self-registration cannot set `role` | test |
| Injection | Zod types reject operator objects; Express 5 query parser never builds objects; search regexes are escaped | tests incl. `q=.*` |
| Resource abuse | 100 kB body limit, page size ≤ 100, batch ≤ 500, amount ≤ ₹1,00,00,000 | tests (413, 400) |
| Data exposure | `passwordHash` is `select:false`; VPAs masked in UI; socket payloads are slim (no features) | tests |
| Errors | Central handler, no stack traces or internal messages to clients | test |
| Headers | helmet (CSP, HSTS, nosniff, frame-ancestors), `x-powered-by` off | test |
| Real-time | Socket handshake requires a valid JWT; **fixed:** sockets now disconnect at token expiry and when an admin disables the user | `realtime.test.js` |
| ML service | Optional `X-Internal-Key` (constant-time compare); strict pydantic (`extra=forbid`); **fixed:** `/docs` and `/openapi.json` off when `ML_ENV=production` | `ml/service/tests` |
| Config | **added:** production refuses to start without `ML_API_KEY`, with a placeholder `JWT_SECRET`, `CLIENT_ORIGIN=*`, or `RATE_LIMIT_DISABLED=true` | — |
| Fail-safe | ML error/timeout/circuit-open → rules-only, floor MEDIUM, `mlStatus: UNAVAILABLE`, alert raised. Never silently LOW | tests + load test |
| Dependencies | `npm audit --omit=dev`: 0 (backend, frontend); `pip-audit`: no known vulnerabilities | — |
| Logs | **fixed 2026-12-28:** request logs contained bearer tokens; `authorization`, cookies and the internal key are now redacted | `logger.test.js` |
| Secrets | `.env` git-ignored; demo passwords generated per install and never printed or committed | — |

## Automated tests

| Suite | Count | Command |
|---|---|---|
| Backend (Vitest + supertest + socket.io-client) | 48 | `cd backend; npm test` |
| Frontend (Vitest + Testing Library) | 9 | `cd frontend; npm test` |
| ML pipeline + service (pytest) | 8 | `cd ml; .venv\Scripts\python -m pytest -q` |

## Load test (`backend/loadtest/run.js`, autocannon, 20 s per row, throwaway DB)

| Endpoint | Concurrency | Req/s | p50 ms | p99 ms | Errors |
|---|---|---|---|---|---|
| GET /api/health | 50 | ~10,000 | 4 | 8 | 0 |
| GET /api/transactions (auth + Mongo) | 50 | ~590 | 79 | 167 | 0 |
| POST /api/transactions (full scoring) | 10 | ~45 | 176 | 584 | 0 |
| POST /api/transactions (full scoring) | 50 | ~151 | 301 | 1,357 | 0 |

**Finding:** the ML service is the bottleneck (~45–50 scored predictions/s here: RF predict + Isolation Forest + SHAP ≈ 70 ms CPU each).
At 50 concurrent clients it saturates, the 1.5 s timeout / circuit breaker trips, and ~75% of transactions were scored
**rules-only (`UNAVAILABLE`, never LOW)** — the designed degradation, but it means the ML opinion is missing under that load.

**Fix applied:** first run had 94% fallbacks even at 10 clients because the model kept `n_jobs=-1` from training, so each
request started a 12-thread pool (single predict 56 ms → 17 ms with `n_jobs=1`). Serving now forces `n_jobs=1` and scales with workers.

**Update 2026-12-28:** SHAP is now skipped below the high-recall threshold and computed when the transaction is opened (about 54 → 36 ms per
low-risk prediction, single process). The table above predates this and has not been re-measured.

**Further options (not done):**
smaller forest; more ML replicas behind the backend.
