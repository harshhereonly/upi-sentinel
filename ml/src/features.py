"""Leak-free feature engineering.

Every behavioural feature for a transaction uses ONLY transactions that happened before it
(earlier step, or earlier position within the same step). This is what the live system can know
at decision time, so training and inference see the same information.

The same definitions are re-implemented in the Node backend (Phase 5) from MongoDB history;
FEATURE_SPEC below is saved into model metadata as that contract.
"""
import numpy as np
import pandas as pd

CATEGORICAL = ["type"]
TYPE_CATEGORIES = ["CASH_IN", "CASH_OUT", "DEBIT", "PAYMENT", "TRANSFER"]

BEHAVIOURAL_NUMERIC = [
    "log_amount",
    "hour_of_day",
    "sender_prev_txn_count",
    "sender_prev_mean_amount_log",
    "amount_to_sender_mean",
    "hours_since_sender_last_txn",
    "is_new_receiver_for_sender",
    "receiver_prev_in_count",
    "receiver_prev_in_amount_log",
]

# PaySim's balance columns separate fraud almost perfectly in the simulation, but a UPI switch-side
# risk engine would not normally see the counterparties' ledger balances. Kept as an optional,
# separately-reported feature set so the comparison is honest.
BALANCE_NUMERIC = [
    "orig_balance_error",
    "dest_balance_error",
    "orig_emptied",
    "dest_zero_before_and_after",
]

# name -> (numeric features, categorical features)
FEATURE_SETS = {
    "behavioural": (BEHAVIOURAL_NUMERIC, CATEGORICAL),
    # Drops `type`: in PaySim, TRANSFER/CASH_OUT are the only types that ever contain fraud, so the model learns
    # "TRANSFER = suspicious". UPI P2P maps to TRANSFER, which made everyday P2P payments score ~0.98 (domain shift).
    "behavioural_no_type": (BEHAVIOURAL_NUMERIC, []),
    "with_balance": (BEHAVIOURAL_NUMERIC + BALANCE_NUMERIC, CATEGORICAL),
}

FEATURE_SPEC = {
    "type": "transaction type (category)",
    "log_amount": "ln(1 + amount)",
    "hour_of_day": "hour of day of the transaction (PaySim: step % 24)",
    "sender_prev_txn_count": "number of earlier transactions by the same sender",
    "sender_prev_mean_amount_log": "ln(1 + mean amount of sender's earlier transactions); 0 if none",
    "amount_to_sender_mean": "amount / mean of sender's earlier amounts, capped at 1000; -1 if no history",
    "hours_since_sender_last_txn": "hours since sender's previous transaction; -1 if none",
    "is_new_receiver_for_sender": "1 if sender never paid this receiver before",
    "receiver_prev_in_count": "number of earlier transactions received by the receiver",
    "receiver_prev_in_amount_log": "ln(1 + total amount the receiver received earlier)",
    "orig_balance_error": "oldbalanceOrg - amount - newbalanceOrig",
    "dest_balance_error": "oldbalanceDest + amount - newbalanceDest",
    "orig_emptied": "1 if newbalanceOrig == 0 and oldbalanceOrg > 0",
    "dest_zero_before_and_after": "1 if receiver balance is 0 before and after",
}


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Return engineered features + step + target, in chronological order.

    Sorting is stable, so rows inside a step keep their original file order; that order is treated as time.
    """
    df = df.sort_values("step", kind="stable").reset_index(drop=True)
    amount = df["amount"].astype("float64")
    out = pd.DataFrame(index=df.index)
    out["step"] = df["step"].to_numpy()
    out["type"] = pd.Categorical(df["type"].astype(str), categories=TYPE_CATEGORIES)
    out["log_amount"] = np.log1p(amount)
    out["hour_of_day"] = df["step"] % 24

    g = df.groupby("nameOrig", sort=False)
    prev_cnt = g.cumcount()
    prev_sum = g["amount"].cumsum() - amount
    prev_mean = prev_sum / prev_cnt.where(prev_cnt > 0)
    out["sender_prev_txn_count"] = prev_cnt
    out["sender_prev_mean_amount_log"] = np.log1p(prev_mean.fillna(0.0))
    out["amount_to_sender_mean"] = (amount / prev_mean).clip(upper=1000).fillna(-1.0)
    out["hours_since_sender_last_txn"] = (df["step"] - g["step"].shift(1)).fillna(-1)
    out["is_new_receiver_for_sender"] = (df.groupby(["nameOrig", "nameDest"], sort=False).cumcount() == 0).astype("int8")

    gd = df.groupby("nameDest", sort=False)
    out["receiver_prev_in_count"] = gd.cumcount()
    out["receiver_prev_in_amount_log"] = np.log1p(gd["amount"].cumsum() - amount)

    out["orig_balance_error"] = df["oldbalanceOrg"] - amount - df["newbalanceOrig"]
    out["dest_balance_error"] = df["oldbalanceDest"] + amount - df["newbalanceDest"]
    out["orig_emptied"] = ((df["newbalanceOrig"] == 0) & (df["oldbalanceOrg"] > 0)).astype("int8")
    out["dest_zero_before_and_after"] = ((df["oldbalanceDest"] == 0) & (df["newbalanceDest"] == 0)).astype("int8")

    out["isFraud"] = df["isFraud"].to_numpy()
    return out


def chronological_split(feat: pd.DataFrame, train_frac: float, val_frac: float):
    """Split by whole steps so no hour is shared between sets. Expects `feat` sorted by step."""
    cum = feat.groupby("step").size().cumsum() / len(feat)
    train_end = cum[cum <= train_frac].index.max()
    val_end = cum[cum <= train_frac + val_frac].index.max()
    train = feat[feat.step <= train_end]
    val = feat[(feat.step > train_end) & (feat.step <= val_end)]
    test = feat[feat.step > val_end]
    return train, val, test, {"train_last_step": int(train_end), "val_last_step": int(val_end)}
