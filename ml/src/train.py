"""Train, compare and save fraud models on PaySim.

Pipeline: load → clean → leak-free features → chronological split → (train only) legit down-sampling
→ per-model randomized search with TimeSeriesSplit → pick best by VALIDATION PR-AUC → pick threshold on
validation → single final evaluation on TEST → Isolation Forest → SHAP → versioned artefacts.

Usage:
  python -m src.train --version v1.0.0 --feature-set behavioural
  python -m src.train --version v1.0.0-balance --feature-set with_balance
"""
import argparse
import warnings
import json
import platform
import time
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd
import sklearn
import xgboost
from imblearn.over_sampling import SMOTE
from imblearn.pipeline import Pipeline
from scipy.stats import loguniform, randint, uniform
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score
from sklearn.model_selection import RandomizedSearchCV, TimeSeriesSplit
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeClassifier
from xgboost import XGBClassifier

from . import evaluate as ev
from .config import ARTIFACTS_DIR, RANDOM_STATE, RAW_DATA, REPORTS_DIR, TARGET, TRAIN_FRAC, VAL_FRAC
from .data import clean_paysim, file_sha256, load_paysim
from .explain import shap_report

warnings.filterwarnings("ignore", message=".*'C' was deprecated.*", category=FutureWarning)
from .features import FEATURE_SETS, FEATURE_SPEC, TYPE_CATEGORIES, build_features, chronological_split


def make_preprocessor(numeric, categorical):
    # Scaling matters for Logistic Regression; trees ignore it. One shared preprocessor keeps
    # the saved pipeline self-contained: FastAPI passes raw feature columns, the pipeline does the rest.
    parts = [("num", StandardScaler(), numeric)]
    if categorical:
        parts.append(("cat", OneHotEncoder(categories=[TYPE_CATEGORIES], handle_unknown="ignore"), categorical))
    return ColumnTransformer(parts, verbose_feature_names_out=False)


def candidates(numeric, categorical, pos_weight):
    pre = lambda: make_preprocessor(numeric, categorical)  # noqa: E731
    return {
        "logistic_regression": (
            Pipeline([("pre", pre()), ("clf", LogisticRegression(max_iter=3000, class_weight="balanced"))]),
            {"clf__C": loguniform(1e-3, 1e2)},
        ),
        "decision_tree": (
            Pipeline([("pre", pre()), ("clf", DecisionTreeClassifier(class_weight="balanced", random_state=RANDOM_STATE))]),
            {"clf__max_depth": randint(3, 20), "clf__min_samples_leaf": randint(1, 200)},
        ),
        "random_forest": (
            Pipeline([("pre", pre()), ("clf", RandomForestClassifier(
                n_estimators=200, class_weight="balanced_subsample", n_jobs=-1, random_state=RANDOM_STATE))]),
            {"clf__max_depth": randint(5, 25), "clf__min_samples_leaf": randint(1, 50), "clf__max_features": ["sqrt", 0.5]},
        ),
        "xgboost": (
            Pipeline([("pre", pre()), ("clf", XGBClassifier(
                n_estimators=400, tree_method="hist", eval_metric="aucpr", scale_pos_weight=pos_weight,
                n_jobs=-1, random_state=RANDOM_STATE))]),
            {"clf__max_depth": randint(3, 10), "clf__learning_rate": loguniform(0.02, 0.3),
             "clf__subsample": uniform(0.6, 0.4), "clf__colsample_bytree": uniform(0.6, 0.4),
             "clf__min_child_weight": randint(1, 20)},
        ),
        # Imbalance strategy comparison: SMOTE instead of class weighting. SMOTE lives INSIDE the
        # pipeline, so during CV it only ever sees the training folds (no synthetic leakage into validation).
        "xgboost_smote": (
            Pipeline([("pre", pre()), ("smote", SMOTE(sampling_strategy=0.1, random_state=RANDOM_STATE)),
                      ("clf", XGBClassifier(n_estimators=400, tree_method="hist", eval_metric="aucpr",
                                            n_jobs=-1, random_state=RANDOM_STATE))]),
            {"clf__max_depth": randint(3, 10), "clf__learning_rate": loguniform(0.02, 0.3),
             "clf__subsample": uniform(0.6, 0.4), "clf__colsample_bytree": uniform(0.6, 0.4)},
        ),
    }


def downsample_legit(train: pd.DataFrame, rate: float) -> pd.DataFrame:
    """Keep all fraud rows and a random `rate` share of legit rows. TRAIN SET ONLY. Keeps time order."""
    if rate >= 1:
        return train
    rng = np.random.default_rng(RANDOM_STATE)
    keep = (train[TARGET] == 1) | (rng.random(len(train)) < rate)
    return train[keep]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(RAW_DATA))
    ap.add_argument("--version", required=True)
    ap.add_argument("--feature-set", choices=list(FEATURE_SETS), default="behavioural")
    ap.add_argument("--legit-sample-rate", type=float, default=0.1,
                    help="share of legit TRAIN rows kept (speed); val/test are never resampled")
    ap.add_argument("--n-iter", type=int, default=12, help="random-search iterations per model")
    ap.add_argument("--models", default="all", help="comma list or 'all'")
    ap.add_argument("--target-recall", type=float, default=0.80)
    args = ap.parse_args()

    t0 = time.time()
    numeric, categorical = FEATURE_SETS[args.feature_set]
    features = numeric + categorical
    art = ARTIFACTS_DIR / args.version
    rep = REPORTS_DIR / args.version
    art.mkdir(parents=True, exist_ok=True); rep.mkdir(parents=True, exist_ok=True)

    print(f"[1/7] loading {args.data}")
    raw, clean_report = clean_paysim(load_paysim(args.data))
    print(f"[2/7] building features for {len(raw):,} rows")
    feat = build_features(raw); del raw
    train, val, test, split_info = chronological_split(feat, TRAIN_FRAC, VAL_FRAC)
    split_info.update({k: {"rows": int(len(d)), "fraud": int(d[TARGET].sum())}
                       for k, d in [("train", train), ("val", val), ("test", test)]})
    train_fit = downsample_legit(train, args.legit_sample_rate)
    split_info["train_fit_rows_after_legit_downsampling"] = int(len(train_fit))
    print("      split:", json.dumps(split_info))

    X_tr, y_tr = train_fit[features], train_fit[TARGET].to_numpy()
    X_va, y_va = val[features], val[TARGET].to_numpy()
    X_te, y_te = test[features], test[TARGET].to_numpy()
    pos_weight = float((y_tr == 0).sum() / max((y_tr == 1).sum(), 1))

    cands = candidates(numeric, categorical, pos_weight)
    if args.models != "all":
        cands = {k: v for k, v in cands.items() if k in args.models.split(",")}

    print(f"[3/7] tuning {len(cands)} models (TimeSeriesSplit, scoring=PR-AUC)")
    results, fitted, val_curves = {}, {}, {}
    for name, (pipe, space) in cands.items():
        ts = time.time()
        search = RandomizedSearchCV(pipe, space, n_iter=args.n_iter, scoring="average_precision",
                                    cv=TimeSeriesSplit(n_splits=3), random_state=RANDOM_STATE,
                                    n_jobs=1, refit=True, error_score="raise")
        search.fit(X_tr, y_tr)
        proba_va = search.best_estimator_.predict_proba(X_va)[:, 1]
        thr = ev.best_f1_threshold(y_va, proba_va)
        results[name] = {"cv_pr_auc": float(search.best_score_), "best_params": search.best_params_,
                         "val": ev.metrics_at(y_va, proba_va, thr), "fit_seconds": round(time.time() - ts, 1)}
        fitted[name], val_curves[name] = search.best_estimator_, (y_va, proba_va)
        print(f"      {name:20s} cv PR-AUC={search.best_score_:.4f}  val PR-AUC={results[name]['val']['pr_auc']:.4f}"
              f"  val F1={results[name]['val']['f1']:.4f}  ({results[name]['fit_seconds']}s)")
    ev.plot_pr_curves(val_curves, rep / "pr_curves_validation.png", f"Validation PR curves ({args.feature_set})")

    best_name = max(results, key=lambda k: results[k]["val"]["pr_auc"])
    best = fitted[best_name]
    proba_va = val_curves[best_name][1]
    thr_f1 = results[best_name]["val"]["threshold"]
    thr_recall = ev.threshold_for_recall(y_va, proba_va, args.target_recall)
    print(f"[4/7] selected {best_name} by validation PR-AUC; threshold(maxF1 on val)={thr_f1:.4f}")

    print("[5/7] final, one-time evaluation on TEST")
    proba_te = best.predict_proba(X_te)[:, 1]
    test_metrics = {"at_val_max_f1_threshold": ev.metrics_at(y_te, proba_te, thr_f1),
                    f"at_val_recall_{args.target_recall}_threshold": ev.metrics_at(y_te, proba_te, thr_recall)}
    ev.plot_confusion(test_metrics["at_val_max_f1_threshold"]["confusion_matrix"], rep / "confusion_matrix_test.png",
                      f"{best_name} — test")
    print("      test:", json.dumps({k: v for k, v in test_metrics["at_val_max_f1_threshold"].items()
                                     if k != "confusion_matrix"}))

    print("[6/7] Isolation Forest (fit on legit train rows only)")
    legit = train_fit[train_fit[TARGET] == 0][features]
    legit = legit.sample(min(len(legit), 200_000), random_state=RANDOM_STATE)
    iforest = Pipeline([("pre", make_preprocessor(numeric, categorical)),
                        ("iforest", IsolationForest(n_estimators=200, random_state=RANDOM_STATE, n_jobs=-1))])
    iforest.fit(legit)
    raw_tr = -iforest.score_samples(legit)  # higher = more anomalous
    p1, p99 = np.percentile(raw_tr, [1, 99])
    anomaly_te = np.clip((-iforest.score_samples(X_te) - p1) / max(p99 - p1, 1e-9), 0, 1)
    anomaly_metrics = {"test_pr_auc_as_standalone_detector": float(average_precision_score(y_te, anomaly_te)),
                       "normalisation": {"p1": float(p1), "p99": float(p99)}}
    print(f"      anomaly-only test PR-AUC={anomaly_metrics['test_pr_auc_as_standalone_detector']:.4f}")

    print("[7/7] SHAP + saving artefacts")
    global_importance = shap_report(best, X_te, y_te, rep)

    joblib.dump(best, art / "model.joblib")
    joblib.dump(iforest, art / "iforest.joblib")
    metadata = {
        "version": args.version,
        "algorithm": best_name,
        "feature_set": args.feature_set,
        "features": features,
        "feature_spec": {f: FEATURE_SPEC[f] for f in features},
        "type_categories": TYPE_CATEGORIES,
        "threshold": thr_f1,
        "threshold_high_recall": thr_recall,
        "threshold_policy": "max F1 on validation; high_recall = highest threshold reaching target recall on validation",
        "probability_note": (f"Trained with legit rows down-sampled to {args.legit_sample_rate} and class weighting, so raw "
                             "probabilities are inflated vs true base rate; use thresholds, not raw probability, as cut-offs."),
        "anomaly_normalisation": anomaly_metrics["normalisation"],
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset": {"path": str(args.data), "sha256": file_sha256(args.data), "cleaning": clean_report},
        "split": split_info,
        "global_feature_importance": global_importance,
        "env": {"python": platform.python_version(), "sklearn": sklearn.__version__, "xgboost": xgboost.__version__},
    }
    metrics = {"selected_model": best_name, "selection_metric": "validation PR-AUC",
               "model_comparison_validation": results, "test": test_metrics, "anomaly": anomaly_metrics}
    (art / "metadata.json").write_text(json.dumps(metadata, indent=2, default=str))
    (art / "metrics.json").write_text(json.dumps(metrics, indent=2, default=str))
    write_comparison_md(rep / "model_comparison.md", args, best_name, results, test_metrics, anomaly_metrics, split_info)
    print(f"done in {time.time() - t0:.0f}s → {art}")


def write_comparison_md(path, args, best_name, results, test_metrics, anomaly, split):
    L = [f"# Model comparison — {args.version} ({args.feature_set} features)", "",
         "All numbers are produced by `src/train.py`. Model chosen by **validation PR-AUC**; threshold chosen on "
         "validation; test set used once at the end.", "",
         f"Split: train ≤ step {split['train_last_step']}, val ≤ step {split['val_last_step']}, test after. "
         f"Rows/fraud — train {split['train']['rows']:,}/{split['train']['fraud']:,}, "
         f"val {split['val']['rows']:,}/{split['val']['fraud']:,}, test {split['test']['rows']:,}/{split['test']['fraud']:,}.", "",
         "## Validation", "", "| model | CV PR-AUC | val PR-AUC | val ROC-AUC | precision | recall | F1 |",
         "|---|---|---|---|---|---|---|"]
    for n, r in sorted(results.items(), key=lambda kv: -kv[1]["val"]["pr_auc"]):
        v = r["val"]
        L.append(f"| {'**' + n + '**' if n == best_name else n} | {r['cv_pr_auc']:.4f} | {v['pr_auc']:.4f} | "
                 f"{v['roc_auc']:.4f} | {v['precision']:.4f} | {v['recall']:.4f} | {v['f1']:.4f} |")
    L += ["", f"## Test — {best_name}", "", "| threshold policy | thr | precision | recall | F1 | PR-AUC | ROC-AUC | TP | FP | FN |",
          "|---|---|---|---|---|---|---|---|---|---|"]
    for k, m in test_metrics.items():
        c = m["confusion_matrix"]
        L.append(f"| {k} | {m['threshold']:.4f} | {m['precision']:.4f} | {m['recall']:.4f} | {m['f1']:.4f} | "
                 f"{m['pr_auc']:.4f} | {m['roc_auc']:.4f} | {c['tp']} | {c['fp']} | {c['fn']} |")
    L += ["", f"Isolation Forest alone, test PR-AUC: {anomaly['test_pr_auc_as_standalone_detector']:.4f}"]
    path.write_text("\n".join(L), encoding="utf-8")


if __name__ == "__main__":
    main()
