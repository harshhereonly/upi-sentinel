"""SHAP explanations: global summary for reports, and a per-row helper reused by the FastAPI service."""
import numpy as np
import pandas as pd
import shap


def _split(pipeline):
    """Return (preprocessor, final estimator) from a fitted pipeline (SMOTE is skipped at predict time)."""
    return pipeline.named_steps["pre"], pipeline.steps[-1][1]


def make_explainer(pipeline, background: pd.DataFrame | None = None):
    pre, clf = _split(pipeline)
    if hasattr(clf, "coef_"):  # linear model
        return shap.LinearExplainer(clf, pre.transform(background))
    return shap.TreeExplainer(clf)


def shap_values_for(pipeline, explainer, X: pd.DataFrame) -> tuple[np.ndarray, list[str], np.ndarray]:
    pre, _ = _split(pipeline)
    Xt = pre.transform(X)
    Xt = Xt.toarray() if hasattr(Xt, "toarray") else Xt
    sv = explainer.shap_values(Xt)
    if isinstance(sv, list):  # older API returns [class0, class1]
        sv = sv[1]
    sv = np.asarray(sv)
    if sv.ndim == 3:  # (n, features, classes)
        sv = sv[:, :, 1]
    return sv, list(pre.get_feature_names_out()), Xt


def shap_report(pipeline, X: pd.DataFrame, y: np.ndarray, out_dir, n: int = 3000) -> dict:
    """Global SHAP summary on a test sample that includes all fraud rows (up to n)."""
    # Plotting imports live here so the inference container does not need matplotlib.
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    rng = np.random.default_rng(0)
    pos = np.where(y == 1)[0]
    neg = np.where(y == 0)[0]
    idx = np.concatenate([pos[: n // 3], rng.choice(neg, size=min(len(neg), n - min(len(pos), n // 3)), replace=False)])
    Xs = X.iloc[np.sort(idx)]
    explainer = make_explainer(pipeline, Xs)
    sv, names, Xt = shap_values_for(pipeline, explainer, Xs)

    shap.summary_plot(sv, Xt, feature_names=names, show=False, max_display=15)
    plt.tight_layout(); plt.savefig(out_dir / "shap_summary.png", dpi=120); plt.close()
    shap.summary_plot(sv, Xt, feature_names=names, plot_type="bar", show=False, max_display=15)
    plt.tight_layout(); plt.savefig(out_dir / "shap_importance.png", dpi=120); plt.close()

    imp = np.abs(sv).mean(axis=0)
    return {names[i]: float(imp[i]) for i in np.argsort(-imp)}
