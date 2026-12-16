import numpy as np
import pandas as pd

from src.features import BEHAVIOURAL_NUMERIC, build_features, chronological_split


def _df():
    rows = [
        # step, type, amount, orig, dest
        (1, "PAYMENT", 100.0, "C1", "M1"),
        (1, "TRANSFER", 300.0, "C1", "C2"),
        (2, "PAYMENT", 50.0, "C3", "M1"),
        (5, "CASH_OUT", 1000.0, "C1", "C2"),
        (9, "TRANSFER", 10.0, "C2", "C9"),
    ]
    df = pd.DataFrame(rows, columns=["step", "type", "amount", "nameOrig", "nameDest"])
    for c in ["oldbalanceOrg", "newbalanceOrig", "oldbalanceDest", "newbalanceDest"]:
        df[c] = 0.0
    df["isFraud"] = [0, 0, 0, 1, 0]
    return df


def test_sender_history_uses_only_past():
    f = build_features(_df())
    assert f.sender_prev_txn_count.tolist() == [0, 1, 0, 2, 0]
    assert f.amount_to_sender_mean.iloc[0] == -1  # no history
    assert f.amount_to_sender_mean.iloc[1] == 3.0  # 300 / 100
    assert f.amount_to_sender_mean.iloc[3] == 1000 / 200
    assert f.hours_since_sender_last_txn.tolist() == [-1, 0, -1, 4, -1]
    assert f.is_new_receiver_for_sender.tolist() == [1, 1, 1, 0, 1]
    assert f.receiver_prev_in_count.tolist() == [0, 0, 1, 1, 0]


def test_features_do_not_change_when_future_rows_are_removed():
    """Core leakage guarantee: a row's features are identical with or without later rows."""
    full = build_features(_df())
    for cut in range(1, 5):
        partial = build_features(_df().iloc[:cut])
        pd.testing.assert_frame_equal(
            full.loc[: cut - 1, BEHAVIOURAL_NUMERIC].reset_index(drop=True),
            partial[BEHAVIOURAL_NUMERIC].reset_index(drop=True),
        )


def test_chronological_split_has_no_overlap():
    rng = np.random.default_rng(0)
    df = pd.DataFrame({"step": np.sort(rng.integers(1, 100, 1000))})
    tr, va, te, info = chronological_split(df, 0.7, 0.15)
    assert tr.step.max() < va.step.min() <= va.step.max() < te.step.min()
    assert len(tr) + len(va) + len(te) == len(df)
