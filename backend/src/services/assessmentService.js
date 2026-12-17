/**
 * Orchestrates scoring one transaction: features → rules → ML (with fallback) → hybrid score → persist → alert → event.
 */
const crypto = require('crypto');
const Transaction = require('../models/Transaction');
const logger = require('../config/logger');
const { buildFeatures } = require('./featureBuilder');
const { evaluateRules } = require('./ruleEngine');
const { combine } = require('./riskEngine');
const mlClient = require('./mlClient');
const { getActiveRiskConfig } = require('./riskConfigService');
const { createAlertForTransaction } = require('./alertService');
const bus = require('./eventBus');

const newTxnRef = () => `TXN${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

/** Scores a transaction-shaped object without saving anything. */
async function score(txnLike) {
  const cfg = await getActiveRiskConfig();
  const started = Date.now();
  const built = await buildFeatures(txnLike, cfg.rules);
  const rules = evaluateRules(built, cfg.rules);
  let ml = null;
  let mlError;
  try {
    ml = await mlClient.predict(built.features);
  } catch (err) {
    if (!(err instanceof mlClient.MlUnavailableError)) throw err;
    mlError = err.reason;
    logger.warn({ reason: err.reason }, 'Scoring without ML');
  }
  const combined = combine({ ml, rules, cfg });
  return {
    features: built.features,
    assessment: {
      fraudProbability: ml?.fraud_probability ?? null,
      anomalyScore: ml?.anomaly_score ?? null,
      mlComponent: combined.mlComponent,
      ruleScore: rules.ruleScore,
      riskScore: combined.riskScore,
      riskLevel: combined.riskLevel,
      triggeredRules: rules.triggeredRules,
      explanation: ml?.top_features ?? [],
      modelVersion: ml?.model_version ?? null,
      mlStatus: combined.mlStatus,
      mlError,
      riskConfigVersion: cfg.version,
      assessedAt: new Date(),
      latencyMs: Date.now() - started,
    },
  };
}

/** Creates, scores and stores a transaction; raises an alert when needed; emits events for live dashboards. */
async function createAndAssess(input, user) {
  const txn = await Transaction.create({ ...input, txnRef: newTxnRef(), createdBy: user?._id, status: 'PENDING_ASSESSMENT' });
  try {
    const { features, assessment } = await score(txn);
    txn.features = features;
    txn.assessment = assessment;
    txn.status = 'ASSESSED';
    await txn.save();
  } catch (err) {
    txn.status = 'ASSESSMENT_FAILED';
    await txn.save();
    logger.error({ err, txnRef: txn.txnRef }, 'Assessment failed');
    throw err;
  }
  const alert = await createAlertForTransaction(txn);
  bus.emit('transaction:assessed', txn.toJSON());
  if (alert) bus.emit('alert:created', alert.toJSON());
  return { transaction: txn, alert };
}

module.exports = { score, createAndAssess };
