# Resume bullets & interview notes

Every number here was measured in this project (see `ml/reports/` and `docs/SECURITY_AND_TESTING.md`). Describe the
project as a **simulated prototype**; do not imply production use, real UPI data or NPCI/bank integration.

## Resume bullets (pick 3–4)

- Built **UPI Sentinel**, a full-stack fraud-risk platform (React, Express, MongoDB, FastAPI, Socket.IO) with a hybrid engine combining 6 behavioural rules, a Random Forest model and an Isolation Forest into an explainable 0–100 risk score with SHAP explanations per transaction.
- Trained and compared 5 models on 6.36M PaySim transactions (0.13% fraud) using leak-free past-only features, a chronological train/validation/test split and PR-AUC-based selection. Rejected a near-perfect model after finding that its balance features leaked the simulator's fraud mechanism.
- Diagnosed a domain-shift false-positive problem: on simulated P2P traffic, the PaySim-trained model flagged 65 of 440 normal payments HIGH. Retrained without the transaction-type feature, cutting that to 0 on the same traffic while still catching the targeted night-time new-payee fraud scenario.
- Designed fail-safe ML integration (1.5 s timeout, circuit breaker, rules-only fallback with a MEDIUM floor) so model outages never silently pass transactions as legitimate. Verified it under load with autocannon.
- Found and fixed an ML serving bottleneck during load testing: training-time `n_jobs=-1` oversubscribed the CPU, so 94% of requests fell back. Single-row latency dropped from 56 ms to 17 ms, and every transaction at 10 concurrent clients was ML-scored.
- Added real-time alerting (JWT-authenticated Socket.IO, optional Redis adapter), PSI drift monitoring against training distributions, and graph-based mule/fan-out detection.
- Hardened the API against the OWASP API Top 10: zod strict validation, role checks re-read from the database, timing-safe login, token-bound sockets, helmet/CSP, audit logging. Covered by 63 automated tests and CI on GitHub Actions.

## 60-second pitch

"UPI Sentinel scores simulated UPI payments for fraud risk and helps an analyst act on them. Each payment gets features computed
only from earlier activity. Three signals are combined: rules for known patterns, a model trained on 6 million
PaySim transactions, and an anomaly detector. Each score comes with SHAP reasons. High-risk payments become alerts, and alerts
become cases. Only an analyst closing a case marks something as confirmed fraud, so predictions and ground truth never mix.
The most interesting part was finding that my best offline model was wrong for the job. It learned PaySim's 'transfers are
suspicious' shortcut and flagged 15% of normal P2P traffic, so I traded offline PR-AUC for real-world behaviour."

## Likely questions — short answers

**Why not accuracy?** With 0.13% fraud, predicting "legit" for everything scores 99.87% accuracy. I used PR-AUC for
model selection and reported precision, recall, F1, ROC-AUC and confusion matrices.

**How did you prevent leakage?**
- Every behavioural feature uses only earlier rows: cumulative sums shifted by one, ordered by step.
- The split is chronological, not random.
- Resampling (down-sampling legit rows, SMOTE) happens on training data only, with SMOTE inside the CV pipeline.
- Thresholds are chosen on validation, and the test set is used once.
- Unit tests assert that no feature can see the future.
- I dropped `isFlaggedFraud` and the balance columns. The balance model scored ~1.0, which was the warning sign.

**Why is the active model's PR-AUC lower (0.37 vs 0.57)?** The 0.57 model relied on the transaction type. In PaySim only
TRANSFER/CASH_OUT are ever fraud, and UPI P2P maps to TRANSFER. On the same simulated normal traffic the old model
raised 65 HIGH false alarms and the new one 0. An offline metric only matters if the deployment distribution matches.

**Why a hybrid engine instead of just the model?**
- Rules encode known UPI patterns (velocity, mule fan-in, night new payee) that PaySim never contained.
- Rules keep working when the model is down.
- Rules give analysts readable reasons.
- Rule floors make sure that 2 or more independent rules can't be outvoted by a confident but out-of-domain model.

**What happens if the ML service dies?** A timeout or 3 consecutive failures opens the circuit for 30 s. Transactions are scored
rules-only, with level at least MEDIUM, `mlStatus: UNAVAILABLE` and an alert. This was measured under load: at 50 concurrent clients
~75% fell back this way, and none were silently LOW.

**Predicted vs confirmed fraud?** The engine's HIGH/CRITICAL is a *prediction*. Only closing a case with a disposition sets
`label = CONFIRMED_FRAUD` or `LEGITIMATE`. Live precision is computed only on labelled transactions.

**How do you know the model is still valid?** PSI per input and score against the training distribution. Here it is
SIGNIFICANT for most inputs, as expected, because the model was trained on PaySim and is scoring simulated UPI traffic. That is the honest
signal that it needs retraining on representative data.

**How would you scale it?**
- The measured bottleneck is ML scoring (~45–50/s on a laptop).
- More ML workers/replicas.
- Skip synchronous SHAP for LOW scores and compute it lazily.
- A smaller forest.
- Several backend instances sharing Socket.IO and rate limits through Redis (already supported).
- Queue-based async scoring if latency allows.

**Security choices?**
- JWT with the algorithm pinned; the user and role are re-read from the database on every request, so revocation is immediate.
- bcrypt, with timing-safe failure paths.
- zod `.strict()` validation against mass assignment.
- Escaped regex search.
- Helmet/CSP.
- Rate limits.
- The ML service is protected by an internal key and is not publicly exposed.
- The production config refuses unsafe settings.
- An audit log of every state change.

**What would you do next?**
- Labelled UPI-like data and retraining.
- Calibrated probabilities.
- Per-segment thresholds.
- Analyst feedback loop to retrain.
- Async scoring.
- Run the Compose stack on a VM with TLS.

## Things to say honestly if asked
- Live traffic is simulated, and the model was trained on PaySim, so live "accuracy" can't be claimed.
- Precision at the high-recall threshold is low (2.4%), so it is meant for prioritising alerts, not blocking.
- The public demo is a single free container with a throwaway database, not a production deployment.
