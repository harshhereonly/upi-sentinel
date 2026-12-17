const mongoose = require('mongoose');
const { TXN_TYPES, CHANNELS, RISK_LEVELS, TXN_STATUS, ML_STATUS, OUTCOMES } = require('./constants');

const VPA = /^[a-z0-9._-]{2,64}@[a-z0-9]{2,32}$/;

const explanationSchema = new mongoose.Schema(
  { feature: String, value: mongoose.Schema.Types.Mixed, contribution: Number },
  { _id: false },
);

const assessmentSchema = new mongoose.Schema(
  {
    fraudProbability: { type: Number, min: 0, max: 1 }, // null when ML unavailable
    anomalyScore: { type: Number, min: 0, max: 1 },
    mlComponent: { type: Number, min: 0, max: 1 },
    ruleScore: { type: Number, min: 0, max: 100, required: true },
    riskScore: { type: Number, min: 0, max: 100, required: true },
    riskLevel: { type: String, enum: RISK_LEVELS, required: true },
    triggeredRules: [{ code: String, points: Number, reason: String, _id: false }],
    explanation: [explanationSchema],
    modelVersion: String,
    mlStatus: { type: String, enum: ML_STATUS, required: true },
    mlError: String,
    riskConfigVersion: Number,
    assessedAt: { type: Date, required: true },
    latencyMs: Number,
  },
  { _id: false },
);

const transactionSchema = new mongoose.Schema(
  {
    txnRef: { type: String, required: true, unique: true },
    senderVpa: { type: String, required: true, lowercase: true, match: VPA },
    receiverVpa: { type: String, required: true, lowercase: true, match: VPA },
    amountPaise: { type: Number, required: true, min: 1, validate: Number.isInteger },
    currency: { type: String, default: 'INR', enum: ['INR'] },
    type: { type: String, enum: TXN_TYPES, required: true },
    channel: { type: String, enum: CHANNELS, default: 'APP' },
    deviceId: { type: String, maxlength: 64 },
    location: { city: { type: String, maxlength: 60 }, lat: Number, lng: Number },
    initiatedAt: { type: Date, required: true },
    status: { type: String, enum: TXN_STATUS, default: 'PENDING_ASSESSMENT' },
    isSimulated: { type: Boolean, default: true },
    scenario: String, // which simulator scenario produced it (demo data labelling)
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    features: { type: mongoose.Schema.Types.Mixed }, // exact model inputs, for reproducibility and drift
    assessment: assessmentSchema,
    label: {
      outcome: { type: String, enum: OUTCOMES, default: 'UNKNOWN' },
      case: { type: mongoose.Schema.Types.ObjectId, ref: 'FraudCase' },
      labelledAt: Date,
    },
  },
  { timestamps: true },
);

transactionSchema.virtual('amount').get(function amount() {
  return this.amountPaise / 100;
});
transactionSchema.set('toJSON', { virtuals: true, versionKey: false, transform: (d, r) => { delete r.id; return r; } });

transactionSchema.index({ initiatedAt: -1 });
transactionSchema.index({ 'assessment.riskLevel': 1, initiatedAt: -1 });
transactionSchema.index({ senderVpa: 1, initiatedAt: -1 }); // sender velocity / history
transactionSchema.index({ receiverVpa: 1, initiatedAt: -1 }); // receiver fan-in / history
transactionSchema.index({ amountPaise: 1 });
transactionSchema.index({ 'label.outcome': 1 });

module.exports = mongoose.model('Transaction', transactionSchema);
