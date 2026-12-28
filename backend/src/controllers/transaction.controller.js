const Transaction = require('../models/Transaction');
const Alert = require('../models/Alert');
const ModelVersion = require('../models/ModelVersion');
const mlClient = require('../services/mlClient');
const logger = require('../config/logger');
const ApiError = require('../utils/ApiError');
const { toPaise } = require('../utils/money');
const { pageMeta } = require('../utils/pagination');
const { createAndAssess, score } = require('../services/assessmentService');
const { generate } = require('../services/simulator');
const { audit } = require('../services/auditService');

const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SORT_FIELDS = { initiatedAt: 'initiatedAt', amount: 'amountPaise', riskScore: 'assessment.riskScore' };

const toDoc = ({ amount, initiatedAt, ...rest }) => ({ ...rest, amountPaise: toPaise(amount), initiatedAt: initiatedAt ?? new Date() });

async function create(req, res) {
  const { transaction, alert } = await createAndAssess({ ...toDoc(req.body), isSimulated: true }, req.user);
  res.status(201).json({ success: true, data: { transaction, alert } });
}

async function simulate(req, res) {
  const { scenario, count } = req.body;
  const results = [];
  for (const item of generate(scenario, count)) {
    // Sequential on purpose: each transaction's history must include the ones before it.
    results.push(await createAndAssess(toDoc(item), req.user));
  }
  await audit({ req, action: 'SIMULATION_RUN', entityType: 'Transaction', after: { scenario, count } });
  const byLevel = results.reduce((acc, r) => ({ ...acc, [r.transaction.assessment.riskLevel]: (acc[r.transaction.assessment.riskLevel] || 0) + 1 }), {});
  res.status(201).json({
    success: true,
    data: { scenario, created: results.length, alertsCreated: results.filter((r) => r.alert).length, byRiskLevel: byLevel,
      transactions: results.map((r) => r.transaction) },
  });
}

async function list(req, res) {
  const { page, limit, sort, from, to, minAmount, maxAmount, riskLevel, mlStatus, outcome, type, q } = req.query;
  const filter = {};
  if (from || to) filter.initiatedAt = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  if (minAmount !== undefined || maxAmount !== undefined) {
    filter.amountPaise = { ...(minAmount !== undefined && { $gte: toPaise(minAmount) }), ...(maxAmount !== undefined && { $lte: toPaise(maxAmount) }) };
  }
  if (riskLevel) filter['assessment.riskLevel'] = { $in: riskLevel };
  if (mlStatus) filter['assessment.mlStatus'] = mlStatus;
  if (outcome) filter['label.outcome'] = outcome;
  if (type) filter.type = type;
  if (q) {
    const rx = new RegExp(`^${escapeRx(q.toLowerCase())}`);
    filter.$or = [{ txnRef: new RegExp(`^${escapeRx(q.toUpperCase())}`) }, { senderVpa: rx }, { receiverVpa: rx }];
  }
  const dir = sort.startsWith('-') ? -1 : 1;
  const sortField = SORT_FIELDS[sort.replace('-', '')];
  const [items, total] = await Promise.all([
    Transaction.find(filter).select('-features').sort({ [sortField]: dir, _id: dir }).skip((page - 1) * limit).limit(limit),
    Transaction.countDocuments(filter),
  ]);
  res.json({ success: true, data: items, meta: pageMeta(page, limit, total) });
}

async function getOne(req, res) {
  const txn = await Transaction.findById(req.params.id).populate('createdBy', 'name role');
  if (!txn) throw new ApiError(404, 'NOT_FOUND', 'Transaction not found');
  res.json({ success: true, data: txn });
}

// Low-risk transactions are stored without SHAP values; compute them the first time someone looks.
async function ensureExplanation(txn) {
  const a = txn.assessment;
  if (!txn.features || a?.mlStatus !== 'OK' || a.explanation?.length) return;
  try {
    const ml = await mlClient.explain(txn.features);
    if (ml.model_version !== a.modelVersion) return; // never attach another model's reasons
    txn.assessment.explanation = ml.top_features;
    await Transaction.updateOne({ _id: txn._id }, { $set: { 'assessment.explanation': ml.top_features } });
  } catch (err) {
    logger.warn({ reason: err.message }, 'Explanation not available');
  }
}

async function analysis(req, res) {
  const txn = await Transaction.findById(req.params.id);
  if (!txn) throw new ApiError(404, 'NOT_FOUND', 'Transaction not found');
  await ensureExplanation(txn);
  const [senderHistory, receiverStats, alert, model] = await Promise.all([
    Transaction.find({ senderVpa: txn.senderVpa, initiatedAt: { $lt: txn.initiatedAt } })
      .select('txnRef receiverVpa amountPaise type initiatedAt assessment.riskLevel assessment.riskScore')
      .sort({ initiatedAt: -1 }).limit(10),
    Transaction.aggregate([
      { $match: { receiverVpa: txn.receiverVpa, initiatedAt: { $lt: txn.initiatedAt } } },
      { $group: { _id: null, count: { $sum: 1 }, totalPaise: { $sum: '$amountPaise' }, senders: { $addToSet: '$senderVpa' } } },
      { $project: { _id: 0, count: 1, totalAmount: { $divide: ['$totalPaise', 100] }, distinctSenders: { $size: '$senders' } } },
    ]),
    Alert.findOne({ transaction: txn._id }).select('status severity type assignedTo case').populate('assignedTo', 'name'),
    ModelVersion.findOne({ version: txn.assessment?.modelVersion }).select('features').lean(),
  ]);
  // Show only what the scoring model actually used (e.g. v1.1.0+ ignores `type`).
  const used = model?.features;
  const features = used && txn.features ? Object.fromEntries(Object.entries(txn.features).filter(([k]) => used.includes(k))) : txn.features;
  res.json({
    success: true,
    data: {
      transaction: txn,
      assessment: txn.assessment,
      features,
      senderHistory,
      receiverStats: receiverStats[0] || { count: 0, totalAmount: 0, distinctSenders: 0 },
      alert,
    },
  });
}

// Dry-run scoring: nothing is stored, no alert is raised.
async function predict(req, res) {
  const doc = toDoc(req.body);
  const result = await score({ ...doc, initiatedAt: doc.initiatedAt });
  res.json({ success: true, data: { ...result, stored: false } });
}

module.exports = { create, simulate, list, getOne, analysis, predict };
