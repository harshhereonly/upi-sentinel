const mongoose = require('mongoose');
const { CASE_STATUS, PRIORITIES, DISPOSITIONS } = require('./constants');
const { noteSchema, historySchema } = require('./Alert');

const caseSchema = new mongoose.Schema(
  {
    caseRef: { type: String, required: true, unique: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    alerts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Alert' }],
    transactions: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Transaction' }],
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    priority: { type: String, enum: PRIORITIES, default: 'MEDIUM' },
    status: { type: String, enum: CASE_STATUS, default: 'OPEN' },
    notes: [noteSchema],
    findings: { type: String, maxlength: 5000 },
    disposition: { type: String, enum: DISPOSITIONS },
    closedAt: Date,
    history: [historySchema],
  },
  { timestamps: true },
);

// A closed case must say what was concluded.
caseSchema.pre('validate', function requireDisposition() {
  if (this.status === 'CLOSED' && !this.disposition) {
    this.invalidate('disposition', 'disposition is required to close a case');
  }
});

caseSchema.index({ status: 1, assignedTo: 1 });
caseSchema.index({ createdAt: -1 });

module.exports = mongoose.model('FraudCase', caseSchema);
