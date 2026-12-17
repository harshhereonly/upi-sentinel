const RiskConfig = require('../models/RiskConfig');

// Starting values: chosen as reasonable defaults for a demo, NOT tuned on labelled UPI data.
// Admins can change them via PUT /api/settings/risk; every change is versioned and audited.
const DEFAULT_RISK_CONFIG = {
  weights: { ml: 0.6, anomaly: 0.15, rules: 0.25 },
  levels: { medium: 30, high: 60, critical: 85, ruleMediumFloor: 50, ruleHighFloor: 85 },
  rules: {
    velocityWindowMin: 10,
    velocityMaxTxns: 5,
    fanOutWindowMin: 60,
    fanOutMaxReceivers: 5,
    fanInWindowMin: 60,
    fanInMaxSenders: 8,
    amountSpikeMultiplier: 5,
    nightStartHour: 0,
    nightEndHour: 5,
    nightMinAmount: 10000,
    noHistoryLargeAmount: 50000,
  },
};

let cache = null;

async function getActiveRiskConfig() {
  if (cache) return cache;
  let cfg = await RiskConfig.findOne({ isActive: true }).lean();
  if (!cfg) {
    try {
      cfg = (await RiskConfig.create({ version: 1, ...DEFAULT_RISK_CONFIG, isActive: true })).toObject();
    } catch (err) {
      if (err.code !== 11000) throw err; // another request created it concurrently
      cfg = await RiskConfig.findOne({ isActive: true }).lean();
    }
  }
  cache = cfg;
  return cfg;
}

async function updateRiskConfig(patch, userId) {
  const current = await getActiveRiskConfig();
  const next = {
    weights: { ...current.weights, ...patch.weights },
    levels: { ...current.levels, ...patch.levels },
    rules: { ...current.rules, ...patch.rules },
  };
  await RiskConfig.updateOne({ _id: current._id }, { isActive: false });
  const created = await RiskConfig.create({ ...next, version: current.version + 1, isActive: true, updatedBy: userId });
  cache = created.toObject();
  return { before: current, after: cache };
}

const clearRiskConfigCache = () => { cache = null; };

module.exports = { getActiveRiskConfig, updateRiskConfig, clearRiskConfigCache, DEFAULT_RISK_CONFIG };
