/**
 * Read-only aggregations for dashboards. "Flagged" = engine opinion (HIGH/CRITICAL).
 * "Confirmed" = analyst disposition CONFIRMED_FRAUD. The two are always reported separately.
 */
const Transaction = require('../models/Transaction');
const Alert = require('../models/Alert');
const FraudCase = require('../models/FraudCase');
const ModelVersion = require('../models/ModelVersion');
const mlClient = require('./mlClient');

const FLAGGED = ['HIGH', 'CRITICAL'];
const TZ = 'Asia/Kolkata';
const ratio = (a, b) => (b ? Math.round((a / b) * 10000) / 10000 : null);

async function overview() {
  const since24h = new Date(Date.now() - 86400e3);
  const [txAgg, openAlerts, openCases, alertsBySeverity] = await Promise.all([
    Transaction.aggregate([{ $facet: {
      totals: [{ $group: { _id: null, total: { $sum: 1 }, volumePaise: { $sum: '$amountPaise' }, avgRisk: { $avg: '$assessment.riskScore' } } }],
      byLevel: [{ $group: { _id: '$assessment.riskLevel', n: { $sum: 1 } } }],
      byOutcome: [{ $group: { _id: '$label.outcome', n: { $sum: 1 } } }],
      byMl: [{ $group: { _id: '$assessment.mlStatus', n: { $sum: 1 } } }],
      last24h: [{ $match: { initiatedAt: { $gte: since24h } } }, { $group: { _id: null, n: { $sum: 1 }, flagged: { $sum: { $cond: [{ $in: ['$assessment.riskLevel', FLAGGED] }, 1, 0] } } } }],
      simulated: [{ $match: { isSimulated: true } }, { $count: 'n' }],
    } }]),
    Alert.countDocuments({ status: { $in: ['OPEN', 'ACKNOWLEDGED', 'ESCALATED'] } }),
    FraudCase.countDocuments({ status: { $ne: 'CLOSED' } }),
    Alert.aggregate([{ $match: { status: { $in: ['OPEN', 'ACKNOWLEDGED', 'ESCALATED'] } } }, { $group: { _id: '$severity', n: { $sum: 1 } } }]),
  ]);
  const f = txAgg[0];
  const map = (arr) => Object.fromEntries(arr.filter((x) => x._id).map((x) => [x._id, x.n]));
  const byLevel = map(f.byLevel);
  const totals = f.totals[0] || { total: 0, volumePaise: 0, avgRisk: null };
  return {
    totalTransactions: totals.total,
    totalVolume: totals.volumePaise / 100,
    avgRiskScore: totals.avgRisk === null ? null : Math.round(totals.avgRisk * 100) / 100,
    flaggedTransactions: (byLevel.HIGH || 0) + (byLevel.CRITICAL || 0),
    suspiciousTransactions: byLevel.MEDIUM || 0,
    riskLevels: byLevel,
    confirmedFraud: map(f.byOutcome).CONFIRMED_FRAUD || 0,
    confirmedLegitimate: map(f.byOutcome).LEGITIMATE || 0,
    mlUnavailableAssessments: map(f.byMl).UNAVAILABLE || 0,
    last24h: { transactions: f.last24h[0]?.n || 0, flagged: f.last24h[0]?.flagged || 0 },
    openAlerts,
    openAlertsBySeverity: map(alertsBySeverity),
    openCases,
    simulatedTransactions: f.simulated[0]?.n || 0,
    dataNotice: 'All transactions are synthetic (simulator / API). Not real UPI data.',
  };
}

async function trends(days, granularity) {
  const from = new Date(Date.now() - days * 86400e3);
  const format = granularity === 'hour' ? '%Y-%m-%dT%H:00' : '%Y-%m-%d';
  const rows = await Transaction.aggregate([
    { $match: { initiatedAt: { $gte: from } } },
    { $group: {
      _id: { $dateToString: { format, date: '$initiatedAt', timezone: TZ } },
      total: { $sum: 1 },
      volumePaise: { $sum: '$amountPaise' },
      flagged: { $sum: { $cond: [{ $in: ['$assessment.riskLevel', FLAGGED] }, 1, 0] } },
      suspicious: { $sum: { $cond: [{ $eq: ['$assessment.riskLevel', 'MEDIUM'] }, 1, 0] } },
      confirmed: { $sum: { $cond: [{ $eq: ['$label.outcome', 'CONFIRMED_FRAUD'] }, 1, 0] } },
      avgRisk: { $avg: '$assessment.riskScore' },
    } },
    { $sort: { _id: 1 } },
  ]);
  return rows.map((r) => ({ period: r._id, total: r.total, volume: r.volumePaise / 100, flagged: r.flagged, suspicious: r.suspicious,
    confirmed: r.confirmed, avgRiskScore: Math.round(r.avgRisk * 100) / 100 }));
}

async function riskDistribution() {
  const [res] = await Transaction.aggregate([
    { $match: { 'assessment.riskScore': { $exists: true } } },
    { $facet: {
      byLevel: [{ $group: { _id: '$assessment.riskLevel', n: { $sum: 1 } } }],
      histogram: [{ $bucket: { groupBy: '$assessment.riskScore', boundaries: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100.01], default: 'other', output: { n: { $sum: 1 } } } }],
      byType: [{ $group: { _id: { type: '$type', level: '$assessment.riskLevel' }, n: { $sum: 1 } } }],
    } },
  ]);
  return {
    byLevel: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((l) => ({ level: l, count: res.byLevel.find((x) => x._id === l)?.n || 0 })),
    histogram: res.histogram.map((b) => ({ from: b._id, to: b._id === 90 ? 100 : b._id + 10, count: b.n })),
    byType: res.byType.map((x) => ({ type: x._id.type, level: x._id.level, count: x.n })),
  };
}

async function onlinePerformance() {
  // Uses only analyst-labelled transactions. Small samples are reported with their size — no extrapolation.
  const [r] = await Transaction.aggregate([
    { $match: { 'label.outcome': { $in: ['CONFIRMED_FRAUD', 'LEGITIMATE'] } } },
    { $group: {
      _id: null,
      labelled: { $sum: 1 },
      tp: { $sum: { $cond: [{ $and: [{ $in: ['$assessment.riskLevel', FLAGGED] }, { $eq: ['$label.outcome', 'CONFIRMED_FRAUD'] }] }, 1, 0] } },
      fp: { $sum: { $cond: [{ $and: [{ $in: ['$assessment.riskLevel', FLAGGED] }, { $eq: ['$label.outcome', 'LEGITIMATE'] }] }, 1, 0] } },
      fn: { $sum: { $cond: [{ $and: [{ $not: [{ $in: ['$assessment.riskLevel', FLAGGED] }] }, { $eq: ['$label.outcome', 'CONFIRMED_FRAUD'] }] }, 1, 0] } },
      tn: { $sum: { $cond: [{ $and: [{ $not: [{ $in: ['$assessment.riskLevel', FLAGGED] }] }, { $eq: ['$label.outcome', 'LEGITIMATE'] }] }, 1, 0] } },
    } },
  ]);
  const c = r || { labelled: 0, tp: 0, fp: 0, fn: 0, tn: 0 };
  const precision = ratio(c.tp, c.tp + c.fp);
  const recall = ratio(c.tp, c.tp + c.fn);
  return {
    labelledTransactions: c.labelled,
    confusionMatrix: { tp: c.tp, fp: c.fp, fn: c.fn, tn: c.tn },
    precision,
    recall,
    f1: precision && recall ? Math.round((2 * precision * recall / (precision + recall)) * 10000) / 10000 : null,
    note: 'Computed from analyst case dispositions on simulated transactions; only transactions that went through a case are labelled, so recall is biased upward.',
  };
}

async function modelPerformance() {
  const [active, online, mlHealth, latency] = await Promise.all([
    ModelVersion.findOne({ isActive: true }).lean(),
    onlinePerformance(),
    mlClient.health(),
    Transaction.aggregate([
      { $match: { 'assessment.mlStatus': { $exists: true } } },
      { $sort: { createdAt: -1 } }, { $limit: 1000 },
      { $group: { _id: '$assessment.mlStatus', n: { $sum: 1 }, avgLatencyMs: { $avg: '$assessment.latencyMs' } } },
    ]),
  ]);
  return {
    activeModel: active && {
      version: active.version, algorithm: active.algorithm, featureSet: active.featureSet, threshold: active.threshold,
      thresholdHighRecall: active.thresholdHighRecall, trainedAt: active.trainedAt,
      offlineTest: active.metrics?.test, validationComparison: active.metrics?.model_comparison_validation,
      anomaly: active.metrics?.anomaly, globalFeatureImportance: active.globalFeatureImportance,
    },
    offlineNote: 'Offline metrics come from the PaySim chronological test split (synthetic mobile-money data, not UPI).',
    online,
    serving: { mlService: mlHealth, recentAssessments: latency.map((x) => ({ mlStatus: x._id, count: x.n, avgLatencyMs: Math.round(x.avgLatencyMs) })) },
  };
}

async function fraudAnalytics() {
  const [res] = await Transaction.aggregate([{ $facet: {
    ruleHits: [{ $unwind: '$assessment.triggeredRules' }, { $group: { _id: '$assessment.triggeredRules.code', n: { $sum: 1 } } }, { $sort: { n: -1 } }],
    topReasons: [{ $match: { 'assessment.riskLevel': { $in: FLAGGED } } }, { $project: { top: { $arrayElemAt: ['$assessment.explanation', 0] } } },
      { $match: { 'top.feature': { $exists: true } } }, { $group: { _id: '$top.feature', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 10 }],
    flaggedVsConfirmed: [{ $group: { _id: { flagged: { $in: ['$assessment.riskLevel', FLAGGED] }, outcome: '$label.outcome' }, n: { $sum: 1 } } }],
    byScenario: [{ $group: { _id: '$scenario', n: { $sum: 1 }, flagged: { $sum: { $cond: [{ $in: ['$assessment.riskLevel', FLAGGED] }, 1, 0] } }, avgRisk: { $avg: '$assessment.riskScore' } } }],
  } }]);
  return {
    ruleHits: res.ruleHits.map((r) => ({ rule: r._id, count: r.n })),
    topModelReasonsForFlagged: res.topReasons.map((r) => ({ feature: r._id, count: r.n })),
    flaggedVsConfirmed: res.flaggedVsConfirmed.map((r) => ({ flagged: r._id.flagged, outcome: r._id.outcome || 'UNKNOWN', count: r.n })),
    bySimulatorScenario: res.byScenario.map((r) => ({ scenario: r._id || 'manual', count: r.n, flagged: r.flagged, avgRiskScore: Math.round((r.avgRisk || 0) * 100) / 100 })),
  };
}

module.exports = { overview, trends, riskDistribution, modelPerformance, fraudAnalytics, onlinePerformance };
