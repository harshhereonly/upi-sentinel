"""Loads one versioned model bundle and turns feature rows into scored, explained predictions."""
import json
import time
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from src.explain import shap_values_for


class ModelBundle:
    def __init__(self, model_dir: Path, top_k: int = 5):
        self.dir = Path(model_dir)
        meta_path = self.dir / "metadata.json"
        if not meta_path.exists():
            raise FileNotFoundError(f"No model bundle at {self.dir} (metadata.json missing)")
        self.meta = json.loads(meta_path.read_text())
        self.model = joblib.load(self.dir / "model.joblib")
        self.iforest = joblib.load(self.dir / "iforest.joblib")
        self.features: list[str] = self.meta["features"]
        self.anomaly_features: list[str] = self.meta.get("anomaly_features", self.features)
        self.threshold = float(self.meta["threshold"])
        self.threshold_high_recall = float(self.meta.get("threshold_high_recall", self.threshold))
        norm = self.meta["anomaly_normalisation"]
        self.p1, self.p99 = float(norm["p1"]), float(norm["p99"])
        self.top_k = top_k
        self.clf = self.model.steps[-1][1]
        self.pre = self.model.named_steps["pre"]
        self.is_linear = hasattr(self.clf, "coef_")
        # Serving scores 1–500 rows per call. Training-time n_jobs=-1 would start a thread pool per request, and under
        # concurrent load that oversubscribes the CPU (measured: 56 ms -> 17 ms per single-row predict with n_jobs=1).
        # Scale with uvicorn --workers instead.
        inner = self.iforest.steps[-1][1] if hasattr(self.iforest, "steps") else self.iforest
        for est in (self.clf, inner):
            if hasattr(est, "n_jobs"):
                est.n_jobs = 1
        if not self.is_linear:
            import shap
            self.explainer = shap.TreeExplainer(self.clf)

    @property
    def version(self) -> str:
        return self.meta["version"]

    def info(self) -> dict:
        keys = ["version", "algorithm", "feature_set", "features", "feature_spec", "threshold",
                "threshold_high_recall", "threshold_policy", "probability_note", "trained_at", "split",
                "global_feature_importance", "env"]
        out = {k: self.meta.get(k) for k in keys}
        out["dataset_sha256"] = self.meta.get("dataset", {}).get("sha256")
        metrics_path = self.dir / "metrics.json"
        if metrics_path.exists():
            out["metrics"] = json.loads(metrics_path.read_text())
        return out

    def _frame(self, rows: list[dict]) -> pd.DataFrame:
        df = pd.DataFrame(rows)
        missing = [f for f in self.features if f not in df.columns or df[f].isna().any()]
        if missing:
            raise ValueError(f"Missing features required by model {self.version}: {missing}")
        return df[self.features]

    def _contributions(self, X: pd.DataFrame) -> tuple[np.ndarray, list[str]]:
        if self.is_linear:
            # For a linear model on standardised inputs, coef * x is the contribution relative to the
            # training mean — the same quantity linear SHAP reports with a mean background.
            Xt = self.pre.transform(X)
            Xt = Xt.toarray() if hasattr(Xt, "toarray") else Xt
            return Xt * self.clf.coef_[0], list(self.pre.get_feature_names_out())
        sv, names, _ = shap_values_for(self.model, self.explainer, X)
        return sv, names

    def predict(self, rows: list[dict], explain: str = "always") -> list[dict]:
        """explain: 'always', or 'auto' = SHAP only for rows at/above the high-recall threshold (the costly step)."""
        t0 = time.perf_counter()
        X = self._frame(rows)
        proba = self.model.predict_proba(X)[:, 1]
        raw_anom = -self.iforest.score_samples(X[self.anomaly_features])
        anomaly = np.clip((raw_anom - self.p1) / max(self.p99 - self.p1, 1e-9), 0, 1)
        wanted = np.arange(len(rows)) if explain == "always" else np.flatnonzero(proba >= self.threshold_high_recall)
        contrib, names = self._contributions(X.iloc[wanted]) if len(wanted) else ([], [])
        by_row = dict(zip(wanted.tolist(), contrib))
        latency = (time.perf_counter() - t0) * 1000 / len(rows)

        results = []
        for i in range(len(rows)):
            c = by_row.get(i)
            order = np.argsort(-np.abs(c))[: self.top_k] if c is not None else []
            top = []
            for j in order:
                name = names[j]
                if name.startswith("type_"):  # one-hot column: report whether this txn has that type
                    value = int(rows[i].get("type") == name[len("type_"):])
                else:
                    value = rows[i].get(name)
                top.append({"feature": name, "value": value, "contribution": round(float(c[j]), 6)})
            results.append({
                "fraud_probability": round(float(proba[i]), 6),
                "above_threshold": bool(proba[i] >= self.threshold),
                "threshold": self.threshold,
                "threshold_high_recall": self.threshold_high_recall,
                "anomaly_score": round(float(anomaly[i]), 6),
                "top_features": top,
                "model_version": self.version,
                "algorithm": self.meta["algorithm"],
                "latency_ms": round(latency, 2),
            })
        return results
