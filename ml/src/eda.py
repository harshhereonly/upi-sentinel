"""Exploratory data analysis for PaySim. Writes figures + a markdown summary of computed numbers.

Usage:  python -m src.eda [--data PATH] [--tag NAME]
"""
import argparse
import json

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import seaborn as sns  # noqa: E402

from .config import RAW_DATA, REPORTS_DIR  # noqa: E402
from .data import PAYSIM_DTYPES, load_paysim  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(RAW_DATA))
    ap.add_argument("--tag", default="paysim")
    args = ap.parse_args()

    out = REPORTS_DIR / args.tag / "eda"
    out.mkdir(parents=True, exist_ok=True)
    sns.set_theme(style="whitegrid")

    df = load_paysim(args.data)
    s = {}
    s["rows"], s["columns"] = int(len(df)), list(df.columns)
    s["nulls"] = {k: int(v) for k, v in df.isna().sum().items()}
    s["exact_duplicates"] = int(df.duplicated().sum())
    s["step_range"] = [int(df.step.min()), int(df.step.max())]
    s["fraud_count"] = int(df.isFraud.sum())
    s["fraud_rate"] = float(df.isFraud.mean())
    by_type = df.groupby("type", observed=True)["isFraud"].agg(["count", "sum", "mean"])
    s["fraud_by_type"] = {t: {"count": int(r["count"]), "fraud": int(r["sum"]), "rate": float(r["mean"])}
                          for t, r in by_type.iterrows()}
    s["isFlaggedFraud_vs_isFraud"] = pd.crosstab(df.isFlaggedFraud, df.isFraud).to_dict()
    s["amount_by_class"] = {int(k): {q: float(v) for q, v in g.describe().items()}
                            for k, g in df.groupby("isFraud")["amount"]}
    s["unique_senders"] = int(df.nameOrig.nunique())
    s["senders_with_multiple_txns"] = int((df.nameOrig.value_counts() > 1).sum())
    s["unique_receivers"] = int(df.nameDest.nunique())

    # Leakage probe: how cleanly do balance inconsistencies separate the classes?
    err_orig = df.oldbalanceOrg - df.amount - df.newbalanceOrig
    err_dest = df.oldbalanceDest + df.amount - df.newbalanceDest
    s["balance_probe"] = {
        "share_dest_balances_both_zero_fraud": float(((df.oldbalanceDest == 0) & (df.newbalanceDest == 0))[df.isFraud == 1].mean()),
        "share_dest_balances_both_zero_legit": float(((df.oldbalanceDest == 0) & (df.newbalanceDest == 0))[df.isFraud == 0].mean()),
        "median_abs_orig_error_fraud": float(err_orig[df.isFraud == 1].abs().median()),
        "median_abs_orig_error_legit": float(err_orig[df.isFraud == 0].abs().median()),
        "median_abs_dest_error_fraud": float(err_dest[df.isFraud == 1].abs().median()),
        "median_abs_dest_error_legit": float(err_dest[df.isFraud == 0].abs().median()),
    }

    # Figures
    fig, ax = plt.subplots(figsize=(5, 4))
    df.isFraud.value_counts().sort_index().plot.bar(ax=ax, log=True, color=["#64748b", "#e11d48"])
    ax.set(title="Class balance (log scale)", xlabel="isFraud", ylabel="rows")
    fig.tight_layout(); fig.savefig(out / "class_balance.png", dpi=120); plt.close(fig)

    fig, ax = plt.subplots(figsize=(7, 4))
    by_type[["count", "sum"]].rename(columns={"count": "all", "sum": "fraud"}).plot.bar(ax=ax, log=True)
    ax.set(title="Transactions and fraud by type (log)", ylabel="rows")
    fig.tight_layout(); fig.savefig(out / "fraud_by_type.png", dpi=120); plt.close(fig)

    fig, ax = plt.subplots(figsize=(7, 4))
    sample = df.sample(min(len(df), 300_000), random_state=0)
    sample = pd.concat([sample, df[df.isFraud == 1]]).drop_duplicates()
    for lbl, color in [(0, "#64748b"), (1, "#e11d48")]:
        sns.histplot(np.log10(sample.loc[sample.isFraud == lbl, "amount"]), ax=ax, stat="density",
                     bins=60, color=color, alpha=0.5, label=f"isFraud={lbl}")
    ax.set(title="log10(amount) by class", xlabel="log10(amount)"); ax.legend()
    fig.tight_layout(); fig.savefig(out / "amount_by_class.png", dpi=120); plt.close(fig)

    per_step = df.groupby("step")["isFraud"].agg(["count", "sum"])
    fig, ax1 = plt.subplots(figsize=(9, 4))
    ax1.plot(per_step.index, per_step["count"], color="#64748b", lw=0.8, label="all txns")
    ax2 = ax1.twinx()
    ax2.plot(per_step.index, per_step["sum"], color="#e11d48", lw=0.8, label="fraud")
    ax1.set(title="Volume and fraud over time (step = hour)", xlabel="step", ylabel="all txns")
    ax2.set_ylabel("fraud")
    fig.tight_layout(); fig.savefig(out / "fraud_over_time.png", dpi=120); plt.close(fig)

    hourly = df.assign(hour=df.step % 24).groupby("hour")["isFraud"].mean()
    fig, ax = plt.subplots(figsize=(7, 4))
    hourly.plot.bar(ax=ax, color="#0ea5e9")
    ax.set(title="Fraud rate by hour of day", ylabel="fraud rate")
    fig.tight_layout(); fig.savefig(out / "fraud_rate_by_hour.png", dpi=120); plt.close(fig)
    s["fraud_rate_by_hour"] = {int(k): float(v) for k, v in hourly.items()}

    (out / "eda_summary.json").write_text(json.dumps(s, indent=2, default=str))
    lines = [f"# EDA summary ({args.tag})", "", "Numbers below are computed by `src/eda.py`; nothing is hand-typed.", "",
             f"- Rows: {s['rows']:,}  |  steps {s['step_range'][0]}–{s['step_range'][1]}",
             f"- Fraud: {s['fraud_count']:,} ({s['fraud_rate']:.4%})",
             f"- Exact duplicates: {s['exact_duplicates']}  |  nulls: {sum(s['nulls'].values())}",
             f"- Senders: {s['unique_senders']:,} (with >1 txn: {s['senders_with_multiple_txns']:,}); receivers: {s['unique_receivers']:,}",
             "", "## Fraud by type", "", "| type | rows | fraud | rate |", "|---|---|---|---|"]
    lines += [f"| {t} | {v['count']:,} | {v['fraud']:,} | {v['rate']:.4%} |" for t, v in s["fraud_by_type"].items()]
    lines += ["", "## Balance-column leakage probe", "", "```", json.dumps(s["balance_probe"], indent=2), "```",
              "", "Figures: " + ", ".join(sorted(p.name for p in out.glob("*.png")))]
    (out / "eda_summary.md").write_text("\n".join(lines), encoding="utf-8")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
