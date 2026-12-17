# Architecture

Diagrams are Mermaid (rendered by GitHub). Everything shown runs on **simulated** data; there is no connection to
NPCI, banks or any live UPI system.

## System context

```mermaid
flowchart LR
  analyst([Analyst / Admin<br/>browser]) -->|HTTPS| web
  subgraph stack[UPI Sentinel]
    web[React SPA<br/>served by nginx]
    api[Backend API<br/>Express 5 + Socket.IO]
    ml[ML service<br/>FastAPI]
    db[(MongoDB)]
    redis[(Redis<br/>optional)]
  end
  web -->|/api REST| api
  web <-->|/socket.io live events| api
  api -->|features → score<br/>X-Internal-Key, 1.5 s timeout| ml
  api --> db
  api -.->|pub/sub + rate-limit counters| redis
  sim[[Transaction simulator<br/>fictional VPAs]] --> api
  train[[Offline training<br/>PaySim 6.36M rows]] -->|model.joblib, iforest,<br/>reference.json| ml
```

## Scoring a transaction

```mermaid
sequenceDiagram
  autonumber
  participant C as Client / simulator
  participant A as Backend
  participant M as Mongo
  participant ML as ML service
  participant S as Browsers (Socket.IO)
  C->>A: POST /api/transactions (validated with zod)
  A->>M: sender & receiver history (past only)
  A->>A: build behavioural features + run 6 rules
  alt circuit closed
    A->>ML: /predict (timeout 1.5 s)
    ML-->>A: probability, anomaly, SHAP top features
  else ML error / timeout / circuit open
    A->>A: rules-only, floor MEDIUM, mlStatus = UNAVAILABLE
  end
  A->>A: hybrid score = 0.6·ML + 0.15·anomaly + 0.25·rules → level (+ rule floors)
  A->>M: save transaction + assessment
  opt HIGH / CRITICAL or ML unavailable
    A->>M: create alert
  end
  A-->>C: 201 transaction + assessment
  A--)S: transaction:new / alert:new
```

## Predicted vs confirmed fraud

```mermaid
stateDiagram-v2
  [*] --> Scored: risk engine
  Scored --> Flagged: HIGH / CRITICAL (prediction)
  Scored --> NotFlagged: LOW / MEDIUM
  Flagged --> Alert
  Alert --> Case: analyst groups alerts
  Alert --> Dismissed: false positive
  Case --> ConfirmedFraud: closed with disposition
  Case --> Legitimate: closed with disposition
  ConfirmedFraud --> [*]: transaction.label = CONFIRMED_FRAUD
  Legitimate --> [*]: transaction.label = LEGITIMATE
```
Only a closed case sets the label. Dashboards show "flagged (predicted)" and "confirmed" separately, and model
precision on live data is computed only from analyst-labelled transactions.

## ML pipeline (offline)

```mermaid
flowchart LR
  raw[PaySim CSV] --> clean[clean + checksum]
  clean --> feat[past-only behavioural features<br/>no balance columns, no isFlaggedFraud]
  feat --> split[chronological split<br/>train ≤322 · val ≤377 · test]
  split --> tr[train: 10% legit down-sample<br/>RandomizedSearchCV + TimeSeriesSplit<br/>scored on PR-AUC]
  tr --> sel[select by validation PR-AUC<br/>thresholds on validation]
  sel --> test[test set used once]
  test --> art[artefacts + reports]
  tr --> iso[Isolation Forest on legit train rows]
  iso --> art
```

## Data model (MongoDB)

```mermaid
erDiagram
  USER ||--o{ AUDIT_LOG : performs
  TRANSACTION ||--o| ALERT : raises
  ALERT }o--o| FRAUD_CASE : "grouped into"
  FRAUD_CASE }o--o{ TRANSACTION : links
  MODEL_VERSION ||--o{ TRANSACTION : "scored by"
  RISK_CONFIG ||--o{ TRANSACTION : "weights used"
  TRANSACTION {
    string txnRef
    string senderVpa
    string receiverVpa
    int amountPaise
    object features
    object assessment
    object label
  }
  FRAUD_CASE {
    string caseRef
    string status
    string disposition
  }
```
