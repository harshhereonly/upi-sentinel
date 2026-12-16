"""Generate a SMALL FAKE PaySim-shaped CSV for smoke-testing the pipeline only.

The numbers a model scores on this file say nothing about real performance — the fraud pattern is
hand-made. Use the real PaySim CSV for any reported metric.
Usage: python -m src.make_sample [--rows 80000]
"""
import argparse

import numpy as np
import pandas as pd

from .config import SAMPLE_DATA


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rows", type=int, default=80_000)
    args = ap.parse_args()
    rng = np.random.default_rng(7)
    n = args.rows
    step = np.sort(rng.integers(1, 300, n))
    types = rng.choice(["CASH_IN", "CASH_OUT", "DEBIT", "PAYMENT", "TRANSFER"], n, p=[.22, .35, .01, .34, .08])
    senders = np.array([f"C{i}" for i in rng.integers(0, n // 3, n)])
    receivers = np.array([f"{'M' if t == 'PAYMENT' else 'C'}{i}" for t, i in zip(types, rng.integers(0, n // 4, n))])
    amount = np.round(rng.lognormal(9, 1.3, n), 2)
    is_fraud = np.zeros(n, dtype=int)
    cand = np.isin(types, ["TRANSFER", "CASH_OUT"])
    is_fraud[cand & (rng.random(n) < 0.03)] = 1
    amount[is_fraud == 1] *= rng.uniform(2, 8, is_fraud.sum())
    old_org = np.round(amount * rng.uniform(0.5, 3, n), 2)
    old_org[is_fraud == 1] = amount[is_fraud == 1]
    new_org = np.clip(old_org - amount, 0, None)
    old_dest = np.round(rng.lognormal(10, 1.5, n), 2)
    old_dest[is_fraud == 1] = 0
    new_dest = old_dest + np.where(rng.random(n) < 0.9, amount, 0)
    df = pd.DataFrame({"step": step, "type": types, "amount": amount, "nameOrig": senders, "oldbalanceOrg": old_org,
                       "newbalanceOrig": new_org, "nameDest": receivers, "oldbalanceDest": old_dest,
                       "newbalanceDest": new_dest, "isFraud": is_fraud,
                       "isFlaggedFraud": ((types == "TRANSFER") & (amount > 200_000)).astype(int)})
    SAMPLE_DATA.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(SAMPLE_DATA, index=False)
    print(f"wrote {len(df):,} FAKE rows ({df.isFraud.sum()} fraud) → {SAMPLE_DATA}")


if __name__ == "__main__":
    main()
