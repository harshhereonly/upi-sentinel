# Model comparison — v1.1.0 (behavioural_no_type features)

All numbers are produced by `src/train.py`. Model chosen by **validation PR-AUC**; threshold chosen on validation; test set used once at the end.

Split: train ≤ step 322, val ≤ step 377, test after. Rows/fraud — train 4,433,700/3,630, val 973,173/570, test 955,731/3,997.

## Validation

| model | CV PR-AUC | val PR-AUC | val ROC-AUC | precision | recall | F1 |
|---|---|---|---|---|---|---|
| **random_forest** | 0.4256 | 0.2191 | 0.8911 | 0.5391 | 0.2298 | 0.3223 |
| xgboost_smote | 0.4065 | 0.1868 | 0.8880 | 0.3723 | 0.1842 | 0.2465 |
| xgboost | 0.4319 | 0.1840 | 0.8915 | 0.5957 | 0.1965 | 0.2955 |
| decision_tree | 0.2993 | 0.1479 | 0.8339 | 0.3953 | 0.1754 | 0.2430 |
| logistic_regression | 0.2519 | 0.0313 | 0.8566 | 0.0775 | 0.0982 | 0.0866 |

## Test — random_forest

| threshold policy | thr | precision | recall | F1 | PR-AUC | ROC-AUC | TP | FP | FN |
|---|---|---|---|---|---|---|---|---|---|
| at_val_max_f1_threshold | 0.9379 | 0.6404 | 0.2740 | 0.3837 | 0.3688 | 0.9085 | 1095 | 615 | 2902 |
| at_val_recall_0.8_threshold | 0.3798 | 0.0240 | 0.8254 | 0.0466 | 0.3688 | 0.9085 | 3299 | 134294 | 698 |

Isolation Forest alone, test PR-AUC: 0.0209