"""Central paths and constants for the ML pipeline."""
import sys
from pathlib import Path

# Windows consoles default to cp1252; force UTF-8 so log lines with arrows/dashes do not crash.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)

ML_DIR = Path(__file__).resolve().parents[1]
RAW_DATA = ML_DIR / "data" / "raw" / "paysim.csv"
SAMPLE_DATA = ML_DIR / "data" / "sample" / "paysim_synthetic_sample.csv"
ARTIFACTS_DIR = ML_DIR / "artifacts"
REPORTS_DIR = ML_DIR / "reports"

RANDOM_STATE = 42
TARGET = "isFraud"

# Chronological split on PaySim `step` (1 step = 1 hour). Fractions are of rows, in time order.
TRAIN_FRAC = 0.70
VAL_FRAC = 0.15  # test = remaining 0.15
