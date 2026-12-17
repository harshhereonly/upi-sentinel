"""Request/response contracts. Field definitions mirror src/features.FEATURE_SPEC."""
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

TxnType = Literal["CASH_IN", "CASH_OUT", "DEBIT", "PAYMENT", "TRANSFER"]


class TransactionFeatures(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: TxnType
    log_amount: float = Field(ge=0, le=30)
    hour_of_day: int = Field(ge=0, le=23)
    sender_prev_txn_count: int = Field(ge=0)
    sender_prev_mean_amount_log: float = Field(ge=0, le=30)
    amount_to_sender_mean: float = Field(ge=-1, le=1000, description="-1 when sender has no history")
    hours_since_sender_last_txn: float = Field(ge=-1, description="-1 when sender has no history")
    is_new_receiver_for_sender: int = Field(ge=0, le=1)
    receiver_prev_in_count: int = Field(ge=0)
    receiver_prev_in_amount_log: float = Field(ge=0, le=40)
    # Only required by models trained with the `with_balance` feature set
    orig_balance_error: float | None = None
    dest_balance_error: float | None = None
    orig_emptied: int | None = Field(default=None, ge=0, le=1)
    dest_zero_before_and_after: int | None = Field(default=None, ge=0, le=1)


class FeatureContribution(BaseModel):
    feature: str
    value: float | int | str | None
    contribution: float


class Prediction(BaseModel):
    fraud_probability: float
    above_threshold: bool
    threshold: float
    threshold_high_recall: float
    anomaly_score: float
    top_features: list[FeatureContribution]
    model_version: str
    algorithm: str
    latency_ms: float


class BatchRequest(BaseModel):
    transactions: list[TransactionFeatures] = Field(min_length=1, max_length=500)


class BatchResponse(BaseModel):
    predictions: list[Prediction]
