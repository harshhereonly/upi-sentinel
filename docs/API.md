# UPI Sentinel — REST API (Phase 5)

Base URL: `http://localhost:5000/api` (dev: the Vite proxy also serves `/api` on :5173).
All data is synthetic. No real VPAs, PINs or OTPs are accepted or stored.

## Conventions
- **Auth:** `Authorization: Bearer <JWT>` (HS256, default 8h). Every route except `/health`, `/auth/register` and `/auth/login` requires it. Unknown routes under `/api` return 401 to anonymous callers.
- **Roles:** `ADMIN`, `ANALYST`. Admin-only: `/users` (except `/users/assignable`), `PUT /settings/risk`, `/audit-logs`.
- **Success:** `{ "success": true, "data": ..., "meta"?: { page, limit, total, totalPages } }`
- **Error:** `{ "success": false, "error": { "code", "message", "details"? } }`

| HTTP | code | when |
|---|---|---|
| 400 | VALIDATION_ERROR / INVALID_ID / BAD_JSON / DISPOSITION_REQUIRED / INVALID_ASSIGNEE | bad input |
| 401 | UNAUTHENTICATED / INVALID_CREDENTIALS | missing, invalid or expired token, or a disabled account |
| 403 | FORBIDDEN | role not allowed |
| 404 | NOT_FOUND | unknown id |
| 409 | CONFLICT / INVALID_TRANSITION / ALERT_ALREADY_IN_CASE / CASE_CLOSED | state conflict |
| 429 | RATE_LIMITED | 600 req/15 min per IP; auth 10/15 min; simulate 10/min |
| 500 | INTERNAL | never includes stack traces |

- **Pagination:** `page` (≥1, default 1) and `limit` (1–100, default 20).
- **Amounts:** rupees in requests and responses (max 2 decimals), stored internally as integer paise.

---

## Auth
### POST /auth/register (public)
Body `{ name (2–80), email, password (10–128, a letter and a digit) }`. Unknown fields are rejected. Always creates an **ANALYST**.
→ 201 `{ token, user }`. 409 if the email already exists.
```bash
curl -X POST localhost:5000/api/auth/register -H "Content-Type: application/json" \
  -d '{"name":"Riya","email":"riya@example.test","password":"Str0ngPassw0rd"}'
```
### POST /auth/login (public)
Body `{ email, password }` → 200 `{ token, user }`. Wrong password and unknown email return the same 401 `INVALID_CREDENTIALS`.
### GET /auth/me
→ the current user (never includes the password hash).
### POST /auth/logout
Recorded in the audit log only. JWTs are stateless, so the client discards the token.

## Transactions
### POST /transactions
Creates a transaction, scores it and stores it. An alert is created when needed.
```json
{ "senderVpa": "alice@simbank", "receiverVpa": "bob@demopay", "amount": 1500.50,
  "type": "P2P|P2M|CASH_OUT|CASH_IN", "channel": "APP|QR|COLLECT",
  "deviceId": "optional", "location": { "city": "Pune" }, "initiatedAt": "optional ISO, ≤ now, ≥ now-30d" }
```
Validation:
- A VPA must match `name@bank`.
- Sender and receiver must be different.
- `0 < amount ≤ 10,00,000`.

→ 201 `{ transaction, alert|null }`, where `transaction.assessment` is:
```json
{ "fraudProbability": 0.83, "anomalyScore": 1, "mlComponent": 0.83, "ruleScore": 55, "riskScore": 70.07,
  "riskLevel": "HIGH", "triggeredRules": [{ "code": "VELOCITY_BURST", "points": 30, "reason": "..." }],
  "explanation": [{ "feature": "type_TRANSFER", "value": 1, "contribution": 3.42 }],
  "modelVersion": "v1.0.0", "mlStatus": "OK|UNAVAILABLE", "riskConfigVersion": 1, "assessedAt": "...", "latencyMs": 56 }
```
### POST /transactions/simulate
Body `{ scenario: normal|velocity|fan_out|mule|night_new_payee, count: 1–100 }` → 201 `{ scenario, created, alertsCreated, byRiskLevel, transactions }`.
### GET /transactions
Query parameters:
- `page`, `limit`
- `sort`: one of `±initiatedAt`, `±amount`, `±riskScore`
- `from`, `to`: ISO dates
- `minAmount`, `maxAmount`
- `riskLevel`: CSV, e.g. `HIGH,CRITICAL`
- `mlStatus`, `outcome`, `type`
- `q`: prefix match on txnRef or VPA

### GET /transactions/:id · GET /transactions/:id/analysis
The analysis endpoint returns `{ transaction, assessment, features, senderHistory (last 10), receiverStats, alert }`.

## Fraud
- **POST /fraud/predict:** same body as `POST /transactions`. A **dry run**: nothing is stored and no alert is raised. → `{ features, assessment, stored: false }`
- **GET /fraud/analytics:** returns:
  - `ruleHits`
  - `topModelReasonsForFlagged`
  - `flaggedVsConfirmed`
  - `bySimulatorScenario`

## Alerts
- **GET /alerts:** filters `status` (CSV), `severity` (CSV), `type`, `assignedTo` (`me`, `unassigned` or an id).
- **GET /alerts/:id:** populates the transaction, notes, history and case.
- **PATCH /alerts/:id:** body `{ status?, assignedTo? (id|null), note? }`.
  - Allowed transitions:
    - OPEN → ACKNOWLEDGED, ESCALATED, RESOLVED or DISMISSED
    - ACKNOWLEDGED → ESCALATED, RESOLVED or DISMISSED
    - ESCALATED → RESOLVED or DISMISSED
  - Only an ADMIN may reopen a RESOLVED or DISMISSED alert.
  - Any other transition returns 409 `INVALID_TRANSITION`.
  - Every change is appended to `history` and the audit log.

## Cases
- **POST /cases:** `{ title, alertIds[1–50], assignedTo?, priority?, note? }`. Linked alerts become ESCALATED. 409 if an alert is already in a case.
- **GET /cases:** filters `status` (CSV), `assignedTo` (`me` or an id), `disposition`.
- **GET /cases/:id**
- **PATCH /cases/:id:** `{ status?, assignedTo?, priority?, note?, findings?, disposition? }`.
  - Closing requires a `disposition` of CONFIRMED_FRAUD, FALSE_POSITIVE or INCONCLUSIVE.
  - Closing writes `label.outcome` on the linked transactions. This is the **only** source of "confirmed fraud".
  - Closing resolves the linked alerts (FALSE_POSITIVE dismisses them).
  - A closed case only accepts notes (otherwise 409 `CASE_CLOSED`).

## Analytics
- **GET /analytics/overview:** totals, volume, `flaggedTransactions` (HIGH or CRITICAL), `suspiciousTransactions` (MEDIUM), `confirmedFraud` (analyst-labelled), open alerts and cases, ML-unavailable count, last 24h.
- **GET /analytics/trends?days=1–90&granularity=day|hour:** per-period total, volume, flagged, suspicious, confirmed, average risk (IST buckets).
- **GET /analytics/risk-distribution:** byLevel, a histogram of 10-point buckets, and byType.
- **GET /analytics/model-performance:** returns three groups:
  - **`activeModel`:** offline PaySim test metrics and validation comparison.
  - **`online`:** the confusion matrix from analyst labels.
  - **`serving`:** ML health and latency.

## Model
- **GET /model/versions:** registered versions. `deployable: false` marks the leaky balance-feature model.
- **GET /model/performance:** same payload as `/analytics/model-performance`.

## Users (ADMIN)
- **GET /users/assignable:** any role. Active users for assignment dropdowns.
- **GET /users:** filters `role` and `q`.
- **PATCH /users/:id:** `{ role?, isActive? }`. Admins cannot change themselves. A deactivated user's token stops working immediately.

## Settings
- **GET /settings/risk:** the active risk configuration (weights, level cut-offs, rule parameters, version).
- **PUT /settings/risk (ADMIN):** a partial update.
  - Validation: the weights must not all be 0, and `medium < high < critical`.
  - Each save creates a new version and is audited.

## Audit logs (ADMIN)
- **GET /audit-logs:** filters `entityType`, `entityId`, `actor`, `action`. Append-only, with no update or delete endpoints.

## Health
- **GET /health** (`?deep=1` adds the ML service status). 503 only when MongoDB is down.

---
### Risk scoring summary
- **ML component:** the model probability is mapped through its two validation thresholds. Below the high-recall threshold it maps to 0–0.6, between the thresholds to 0.6–0.85, and above the max-F1 threshold to 0.85–1.
- **Hybrid score:** `riskScore = 100 × (0.6·mlComponent + 0.15·anomaly + 0.25·ruleScore/100)`. The weights are configurable.
- **Levels:** LOW < 30 ≤ MEDIUM < 60 ≤ HIGH < 85 ≤ CRITICAL.
- **Model override:** a model score above its threshold is always at least HIGH.
- **Rule floors:** rule score ≥ 50 (two or more rules) forces at least MEDIUM; ≥ 85 (three or more independent patterns) forces at least HIGH. A single rule (max 30 points) can never raise the level on its own. Both floors are configurable (`levels.ruleMediumFloor`, `levels.ruleHighFloor`).
- **ML down:** scoring uses rules only, the level is never below MEDIUM, `mlStatus=UNAVAILABLE`, and a MODEL_UNAVAILABLE alert is raised.


## Phase 7 additions

### Real-time (Socket.IO, same origin as the API)
Connect with `io(url, { auth: { token: <JWT> } })`. Invalid/expired token or disabled user → `connect_error` "UNAUTHENTICATED".
Server → client only (all writes stay on REST):

| Event | Payload |
|---|---|
| `transaction:new` | `_id, txnRef, senderVpa, receiverVpa, amount (₹), type, initiatedAt, scenario, assessment{riskScore, riskLevel, mlStatus}` |
| `alert:new`, `alert:updated` | `_id, transaction, type, severity, status, createdAt` |
| `case:updated` | `_id, caseRef, status, disposition` |

With `REDIS_URL` set, events fan out across backend instances through the Redis adapter.

### `GET /api/analytics/drift?window=500` (any role)
PSI of each model input and of the fraud/anomaly scores: last `window` ML-scored transactions vs the training distribution
(`ml/artifacts/<version>/reference.json`, served by ML `GET /model/reference`). < 0.10 stable, 0.10–0.25 moderate, > 0.25 significant.
Under 50 transactions → `insufficientData: true`. ML down → 503; ML serving a different version → 409.

### `GET /api/analytics/network?hours=24` (any role)
`totals{accounts, edges, senders, receivers}`, `fanIn[]` / `fanOut[]` hubs (≥3 distinct counterparties):
`vpa, distinct, txns, amount, flagged, maxRisk, first, last, spanMinutes`.

### `GET /api/analytics/network/:vpa?hours=168` (any role)
Ego network: `summary{inbound, outbound}`, `nodes[{id, role: focus|sender|receiver, degree{in,out}}]`,
`edges[{from, to, txns, amount, maxRisk, flagged, confirmed, last}]` (max 40 per direction). Bad VPA → 400.
