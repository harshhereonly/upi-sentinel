# Model comparison — v1.0.0-balance (with_balance features)

All numbers are produced by `src/train.py`. Model chosen by **validation PR-AUC**; threshold chosen on validation; test set used once at the end.

Split: train ≤ step 322, val ≤ step 377, test after. Rows/fraud — train 4,433,700/3,630, val 973,173/570, test 955,731/3,997.

## Validation

| model | CV PR-AUC | val PR-AUC | val ROC-AUC | precision | recall | F1 |
|---|---|---|---|---|---|---|
| **random_forest** | 0.9980 | 1.0000 | 1.0000 | 1.0000 | 1.0000 | 1.0000 |
| xgboost | 0.9982 | 1.0000 | 1.0000 | 1.0000 | 1.0000 | 1.0000 |
| xgboost_smote | 0.9980 | 1.0000 | 1.0000 | 1.0000 | 1.0000 | 1.0000 |
| decision_tree | 0.9967 | 0.9995 | 1.0000 | 1.0000 | 0.9912 | 0.9956 |
| logistic_regression | 0.9181 | 0.7847 | 0.9983 | 0.7650 | 0.7596 | 0.7623 |

## Test — random_forest

| threshold policy | thr | precision | recall | F1 | PR-AUC | ROC-AUC | TP | FP | FN |
|---|---|---|---|---|---|---|---|---|---|
| at_val_max_f1_threshold | 0.9679 | 1.0000 | 0.9960 | 0.9980 | 0.9999 | 1.0000 | 3981 | 0 | 16 |
| at_val_recall_0.8_threshold | 0.9924 | 1.0000 | 0.8214 | 0.9019 | 0.9999 | 1.0000 | 3283 | 0 | 714 |

Isolation Forest alone, test PR-AUC: 0.0687