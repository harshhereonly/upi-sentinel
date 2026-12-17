const mongoose = require('mongoose');

// Admin-tunable risk engine settings. Each save creates a new version document so past assessments stay explainable.
const riskConfigSchema = new mongoose.Schema(
  {
    version: { type: Number, required: true, unique: true },
    weights: {
      ml: { type: Number, min: 0, max: 1, required: true },
      anomaly: { type: Number, min: 0, max: 1, required: true },
      rules: { type: Number, min: 0, max: 1, required: true },
    },
    levels: {
      medium: { type: Number, min: 0, max: 100, required: true },
      high: { type: Number, min: 0, max: 100, required: true },
      critical: { type: Number, min: 0, max: 100, required: true },
      ruleMediumFloor: { type: Number, min: 0, max: 100, default: 50 }, // rule score that forces at least MEDIUM
      ruleHighFloor: { type: Number, min: 0, max: 101, default: 85 }, // rule score that forces at least HIGH (101 = off)
    },
    rules: {
      velocityWindowMin: { type: Number, min: 1, required: true },
      velocityMaxTxns: { type: Number, min: 2, required: true },
      fanOutWindowMin: { type: Number, min: 1, required: true },
      fanOutMaxReceivers: { type: Number, min: 2, required: true },
      fanInWindowMin: { type: Number, min: 1, required: true },
      fanInMaxSenders: { type: Number, min: 2, required: true },
      amountSpikeMultiplier: { type: Number, min: 1, required: true },
      nightStartHour: { type: Number, min: 0, max: 23, required: true },
      nightEndHour: { type: Number, min: 0, max: 23, required: true },
      nightMinAmount: { type: Number, min: 0, required: true },
      noHistoryLargeAmount: { type: Number, min: 0, required: true },
    },
    isActive: { type: Boolean, default: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

riskConfigSchema.index({ isActive: 1 }, { unique: true, partialFilterExpression: { isActive: true } });

module.exports = mongoose.model('RiskConfig', riskConfigSchema);
