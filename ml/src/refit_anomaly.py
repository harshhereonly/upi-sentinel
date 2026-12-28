"""Create a new model version that keeps a trained classifier but refits the Isolation Forest on simulated NORMAL traffic.

Why: the PaySim-fitted forest ranked simulated attacks as LESS unusual than normal traffic (AUC 0.13).
hour_of_day is excluded because the simulator's normal traffic follows the time it is run, not real daily habits.
This adapts the detector to the SIMULATOR. It is not evidence of performance on real UPI traffic.

Usage: python -m src.refit_anomaly --base v1.1.0 --version v1.2.0 --normal normal.json
"""
import argparse
import json
import shutil

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

from .config import ARTIFACTS_DIR, RANDOM_STATE


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--version", required=True)
    ap.add_argument("--normal", required=True)
    args = ap.parse_args()
    base, art = ARTIFACTS_DIR / args.base, ARTIFACTS_DIR / args.version
    art.mkdir(exist_ok=True)
    meta = json.loads((base / "metadata.json").read_text())
    features = [f for f in meta["features"] if f not in ("hour_of_day", "type")]
    X = pd.DataFrame(json.load(open(args.normal, encoding="utf-8")))[features]

    forest = IsolationForest(n_estimators=100, random_state=RANDOM_STATE, n_jobs=1).fit(X)
    raw = -forest.score_samples(X)
    p1, p99 = (float(v) for v in np.percentile(raw, [1, 99]))
    scaled = np.clip((raw - p1) / (p99 - p1), 0, 1)

    joblib.dump(forest, art / "iforest.joblib")
    joblib.dump(joblib.load(base / "model.joblib"), art / "model.joblib", compress=3)
    note = f"Classifier identical to {args.base}; Isolation Forest refitted on {len(X)} simulated normal transactions"
    meta.update(version=args.version, anomaly_features=features, anomaly_normalisation={"p1": p1, "p99": p99}, anomaly_note=note)
    (art / "metadata.json").write_text(json.dumps(meta, indent=2))
    shutil.copy(base / "metrics.json", art / "metrics.json")

    ref = json.loads((base / "reference.json").read_text())
    ref["version"] = args.version
    edges = ref["scores"]["anomaly_score"]["cuts"]
    counts = np.bincount(np.searchsorted(edges, scaled, side="left"), minlength=len(edges) + 1)
    ref["scores"]["anomaly_score"] = {"cuts": edges, "proportions": (counts / len(X)).round(6).tolist(), "n": len(X)}
    (art / "reference.json").write_text(json.dumps(ref, indent=2))
    print(note)


if __name__ == "__main__":
    main()
