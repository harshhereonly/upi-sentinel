# Model comparison — v1.0.0 (behavioural features)

All numbers are produced by `src/train.py`. Model chosen by **validation PR-AUC**; threshold chosen on validation; test set used once at the end.

Split: train ≤ step 322, val ≤ step 377, test after. Rows/fraud — train 4,433,700/3,630, val 973,173/570, test 955,731/3,997.

## Validation

| model | CV PR-AUC | val PR-AUC | val ROC-AUC | precision | recall | F1 |
|---|---|---|---|---|---|---|
| **xgboost** | 0.6272 | 0.3835 | 0.9686 | 0.6964 | 0.3702 | 0.4834 |
| xgboost_smote | 0.6218 | 0.3497 | 0.9702 | 0.7546 | 0.2860 | 0.4148 |
| decision_tree | 0.5535 | 0.3343 | 0.9457 | 0.7712 | 0.3193 | 0.4516 |
| random_forest | 0.5829 | 0.3094 | 0.9695 | 0.6429 | 0.2842 | 0.3942 |
| logistic_regression | 0.2635 | 0.0438 | 0.9314 | 0.2704 | 0.0754 | 0.1180 |

## Test — xgboost

| threshold policy | thr | precision | recall | F1 | PR-AUC | ROC-AUC | TP | FP | FN |
|---|---|---|---|---|---|---|---|---|---|
| at_val_max_f1_threshold | 0.9931 | 0.7992 | 0.3803 | 0.5153 | 0.5693 | 0.9750 | 1520 | 382 | 2477 |
| at_val_recall_0.8_threshold | 0.7476 | 0.1637 | 0.8321 | 0.2736 | 0.5693 | 0.9750 | 3326 | 16989 | 671 |

Isolation Forest alone, test PR-AUC: 0.0469