# EDA summary (paysim)

Numbers below are computed by `src/eda.py`; nothing is hand-typed.

- Rows: 6,362,620  |  steps 1–743
- Fraud: 8,213 (0.1291%)
- Exact duplicates: 0  |  nulls: 0
- Senders: 6,353,307 (with >1 txn: 9,298); receivers: 2,722,362

## Fraud by type

| type | rows | fraud | rate |
|---|---|---|---|
| CASH_IN | 1,399,284 | 0 | 0.0000% |
| CASH_OUT | 2,237,500 | 4,116 | 0.1840% |
| DEBIT | 41,432 | 0 | 0.0000% |
| PAYMENT | 2,151,495 | 0 | 0.0000% |
| TRANSFER | 532,909 | 4,097 | 0.7688% |

## Balance-column leakage probe

```
{
  "share_dest_balances_both_zero_fraud": 0.49628637525873615,
  "share_dest_balances_both_zero_legit": 0.36403176567065976,
  "median_abs_orig_error_fraud": 0.0,
  "median_abs_orig_error_legit": 69049.31,
  "median_abs_dest_error_fraud": 9511.69,
  "median_abs_dest_error_legit": 5123.1
}
```

Figures: amount_by_class.png, class_balance.png, fraud_by_type.png, fraud_over_time.png, fraud_rate_by_hour.png