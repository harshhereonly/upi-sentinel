"""Save the TRAINING distribution of every model input and of the model/anomaly scores, for drift monitoring.

For each numeric feature: interior cut points at training deciles (deduplicated) and the share of training rows per bin.
The backend bins live transactions with the same cut points and computes PSI per feature.
Bin rule (must match backend driftService): bin index = number of cut points strictly below the value.

Usage: python -m src.reference --version v1.1.0
"""
import argparse
import json

import joblib
import numpy as np

from .config import ARTIFACTS_DIR, RANDOM_STATE, RAW_DATA, TRAIN_FRAC, VAL_FRAC
from .data import clean_paysim, load_paysim
from .features import build_features, chronological_split


def bins(values: np.ndarray) -> dict:
    values = values[~np.isnan(values)]
    cuts = np.unique(np.quantile(values, np.linspace(0.1, 0.9, 9)))
    idx = np.searchsorted(cuts, values, side="left")  # count of cuts strictly below value
    counts = np.bincount(idx, minlength=len(cuts) + 1)
    return {"cuts": cuts.round(6).tolist(), "proportions": (counts / counts.sum()).round(6).tolist(), "n": int(len(values))}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--version", required=True)
    ap.add_argument("--data", default=str(RAW_DATA))
    ap.add_argument("--score-sample", type=int, default=200_000)
    args = ap.parse_args()
    art = ARTIFACTS_DIR / args.version
    meta = json.loads((art / "metadata.json").read_text())
    features = meta["features"]

    print("[1/3] loading + features")
    raw, _ = clean_paysim(load_paysim(args.data))
    train, _, _, _ = chronological_split(build_features(raw), TRAIN_FRAC, VAL_FRAC)
    del raw

    print("[2/3] feature distributions")
    ref = {"version": args.version, "source": "PaySim chronological TRAIN split (all rows, before down-sampling)", "features": {}, "scores": {}}
    for f in features:
        if f == "type":
            ref["features"][f] = {"categorical": True, "proportions": train[f].value_counts(normalize=True).round(6).to_dict()}
        else:
            ref["features"][f] = bins(train[f].to_numpy(dtype="float64"))

    print("[3/3] score distributions on a train sample")
    sample = train.sample(min(len(train), args.score_sample), random_state=RANDOM_STATE)[features]
    model = joblib.load(art / "model.joblib")
    iforest = joblib.load(art / "iforest.joblib")
    norm = meta["anomaly_normalisation"]
    proba = model.predict_proba(sample)[:, 1]
    anomaly = np.clip((-iforest.score_samples(sample) - norm["p1"]) / max(norm["p99"] - norm["p1"], 1e-9), 0, 1)
    fixed = lambda v, edges: {"cuts": edges, "proportions": (np.bincount(np.searchsorted(edges, v, side="left"), minlength=len(edges) + 1) / len(v)).round(6).tolist(), "n": int(len(v))}  # noqa: E731
    ref["scores"]["fraud_probability"] = fixed(proba, [0.01, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99])
    ref["scores"]["anomaly_score"] = fixed(anomaly, [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9])

    (art / "reference.json").write_text(json.dumps(ref, indent=2))
    print(f"saved {art / 'reference.json'}")


if __name__ == "__main__":
    main()
