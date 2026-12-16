"""Metrics and plots. Accuracy is intentionally not used for model selection."""
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from sklearn.metrics import (  # noqa: E402
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
)


def best_f1_threshold(y_true, proba) -> float:
    """Threshold that maximises F1 — chosen on VALIDATION data only."""
    p, r, t = precision_recall_curve(y_true, proba)
    f1 = 2 * p[:-1] * r[:-1] / np.clip(p[:-1] + r[:-1], 1e-12, None)
    return float(t[int(np.argmax(f1))]) if len(t) else 0.5


def threshold_for_recall(y_true, proba, target_recall: float) -> float:
    """Highest threshold that still reaches the target recall (validation only)."""
    p, r, t = precision_recall_curve(y_true, proba)
    ok = np.where(r[:-1] >= target_recall)[0]
    return float(t[ok[-1]]) if len(ok) else float(t[0])


def metrics_at(y_true, proba, threshold: float) -> dict:
    pred = (proba >= threshold).astype(int)
    tn, fp, fn, tp = confusion_matrix(y_true, pred, labels=[0, 1]).ravel()
    return {
        "threshold": float(threshold),
        "precision": float(precision_score(y_true, pred, zero_division=0)),
        "recall": float(recall_score(y_true, pred, zero_division=0)),
        "f1": float(f1_score(y_true, pred, zero_division=0)),
        "pr_auc": float(average_precision_score(y_true, proba)),
        "roc_auc": float(roc_auc_score(y_true, proba)),
        "confusion_matrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
        "n": int(len(y_true)),
        "positives": int(np.sum(y_true)),
    }


def plot_pr_curves(curves: dict, path, title: str):
    fig, ax = plt.subplots(figsize=(6, 5))
    for name, (y, proba) in curves.items():
        p, r, _ = precision_recall_curve(y, proba)
        ax.plot(r, p, label=f"{name} (AP={average_precision_score(y, proba):.3f})")
    ax.set(xlabel="Recall", ylabel="Precision", title=title, xlim=(0, 1), ylim=(0, 1.02))
    ax.legend(fontsize=8)
    fig.tight_layout(); fig.savefig(path, dpi=120); plt.close(fig)


def plot_confusion(cm: dict, path, title: str):
    m = np.array([[cm["tn"], cm["fp"]], [cm["fn"], cm["tp"]]])
    fig, ax = plt.subplots(figsize=(4, 4))
    ax.imshow(m, cmap="Blues")
    for (i, j), v in np.ndenumerate(m):
        ax.text(j, i, f"{v:,}", ha="center", va="center", color="black")
    ax.set(xticks=[0, 1], yticks=[0, 1], xticklabels=["pred legit", "pred fraud"],
           yticklabels=["true legit", "true fraud"], title=title)
    fig.tight_layout(); fig.savefig(path, dpi=120); plt.close(fig)
