const mongoose = require('mongoose');

// Registered from ml/artifacts/<version>/metadata.json + metrics.json by scripts/registerModels.js — never typed by hand.
const modelVersionSchema = new mongoose.Schema(
  {
    version: { type: String, required: true, unique: true },
    algorithm: { type: String, required: true },
    featureSet: String,
    features: [String],
    threshold: { type: Number, required: true },
    thresholdHighRecall: Number,
    trainedAt: Date,
    dataset: { sha256: String, rows: Number },
    split: mongoose.Schema.Types.Mixed,
    metrics: mongoose.Schema.Types.Mixed,
    globalFeatureImportance: mongoose.Schema.Types.Mixed,
    deployable: { type: Boolean, default: true },
    notes: String,
    isActive: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// At most one active model.
modelVersionSchema.index({ isActive: 1 }, { unique: true, partialFilterExpression: { isActive: true } });

module.exports = mongoose.model('ModelVersion', modelVersionSchema);
