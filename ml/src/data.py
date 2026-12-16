"""Loading and cleaning PaySim."""
import hashlib
from pathlib import Path

import pandas as pd

PAYSIM_DTYPES = {
    "step": "int32",
    "type": "category",
    "amount": "float64",
    "nameOrig": "string",
    "oldbalanceOrg": "float64",
    "newbalanceOrig": "float64",
    "nameDest": "string",
    "oldbalanceDest": "float64",
    "newbalanceDest": "float64",
    "isFraud": "int8",
    "isFlaggedFraud": "int8",
}


def load_paysim(path: Path) -> pd.DataFrame:
    if not Path(path).exists():
        raise FileNotFoundError(
            f"{path} not found. Download PaySim from https://www.kaggle.com/datasets/ealaxi/paysim1 "
            "and save the CSV as ml/data/raw/paysim.csv"
        )
    df = pd.read_csv(path, dtype=PAYSIM_DTYPES)
    missing = set(PAYSIM_DTYPES) - set(df.columns)
    if missing:
        raise ValueError(f"CSV is missing expected PaySim columns: {sorted(missing)}")
    return df


def clean_paysim(df: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """Basic cleaning. Returns the cleaned frame plus a report of what was done."""
    report = {"rows_in": int(len(df))}
    report["null_counts"] = {k: int(v) for k, v in df.isna().sum().items() if v}
    report["exact_duplicates"] = int(df.duplicated().sum())
    df = df.drop_duplicates()
    df = df[df["amount"] > 0]  # zero/negative amounts are not valid payments
    # isFlaggedFraud is the output of PaySim's own rule (TRANSFER > 200k). Using it as an input would be
    # leakage of a pre-made decision, and it is not something our live system receives. Dropped.
    df = df.drop(columns=["isFlaggedFraud"])
    report["rows_out"] = int(len(df))
    return df.reset_index(drop=True), report


def file_sha256(path: Path, chunk: int = 1 << 20) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while block := f.read(chunk):
            h.update(block)
    return h.hexdigest()
