const mongoose = require('mongoose');
const { ALERT_TYPES, ALERT_STATUS, RISK_LEVELS } = require('./constants');

const noteSchema = new mongoose.Schema(
  { author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, text: { type: String, required: true, maxlength: 2000 } },
  { timestamps: { createdAt: true, updatedAt: false } },
);

const historySchema = new mongoose.Schema(
  { action: String, from: mongoose.Schema.Types.Mixed, to: mongoose.Schema.Types.Mixed, by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, at: { type: Date, default: Date.now } },
  { _id: false },
);

const alertSchema = new mongoose.Schema(
  {
    transaction: { type: mongoose.Schema.Types.ObjectId, ref: 'Transaction', required: true, unique: true },
    type: { type: String, enum: ALERT_TYPES, required: true },
    severity: { type: String, enum: RISK_LEVELS, required: true },
    status: { type: String, enum: ALERT_STATUS, default: 'OPEN' },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    case: { type: mongoose.Schema.Types.ObjectId, ref: 'FraudCase' },
    notes: [noteSchema],
    history: [historySchema],
  },
  { timestamps: true },
);

alertSchema.index({ status: 1, severity: 1, createdAt: -1 });
alertSchema.index({ assignedTo: 1, status: 1 });

module.exports = mongoose.model('Alert', alertSchema);
module.exports.noteSchema = noteSchema;
module.exports.historySchema = historySchema;
