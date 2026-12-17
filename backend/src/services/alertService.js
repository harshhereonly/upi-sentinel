const Alert = require('../models/Alert');
const ApiError = require('../utils/ApiError');

// HIGH/CRITICAL → HIGH_RISK alert. ML unavailable → MODEL_UNAVAILABLE alert so the txn gets human review.
async function createAlertForTransaction(txn) {
  const a = txn.assessment;
  if (!a) return null;
  let type = null;
  if (a.riskLevel === 'HIGH' || a.riskLevel === 'CRITICAL') type = 'HIGH_RISK';
  else if (a.mlStatus === 'UNAVAILABLE') type = 'MODEL_UNAVAILABLE';
  if (!type) return null;
  return Alert.create({
    transaction: txn._id,
    type,
    severity: a.riskLevel,
    history: [{ action: 'CREATED', to: 'OPEN', at: new Date() }],
  });
}

// Allowed status changes. RESOLVED/DISMISSED are final for analysts; an ADMIN may reopen.
const TRANSITIONS = {
  OPEN: ['ACKNOWLEDGED', 'ESCALATED', 'RESOLVED', 'DISMISSED'],
  ACKNOWLEDGED: ['ESCALATED', 'RESOLVED', 'DISMISSED'],
  ESCALATED: ['RESOLVED', 'DISMISSED'],
  RESOLVED: [],
  DISMISSED: [],
};

function assertTransition(from, to, role) {
  if (from === to) return;
  const reopen = to === 'OPEN' && ['RESOLVED', 'DISMISSED'].includes(from) && role === 'ADMIN';
  if (!reopen && !TRANSITIONS[from].includes(to)) {
    throw new ApiError(409, 'INVALID_TRANSITION', `Cannot move alert from ${from} to ${to}`);
  }
}

module.exports = { createAlertForTransaction, assertTransition, TRANSITIONS };
