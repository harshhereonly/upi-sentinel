const router = require('express').Router();
const { z } = require('zod');
const validate = require('../middleware/validate');
const { requireRole } = require('../middleware/auth');
const asyncHandler = require('../utils/asyncHandler');
const { getActiveRiskConfig, updateRiskConfig } = require('../services/riskConfigService');
const { audit } = require('../services/auditService');

const w = z.number().min(0).max(1);
const lvl = z.number().min(1).max(100);
const pos = z.number().int().min(1).max(1440);
const schema = z.object({
  weights: z.object({ ml: w, anomaly: w, rules: w }).partial().optional(),
  levels: z.object({ medium: lvl, high: lvl, critical: lvl, ruleMediumFloor: lvl, ruleHighFloor: z.number().min(1).max(101) }).partial().optional(),
  rules: z.object({
    velocityWindowMin: pos, velocityMaxTxns: z.number().int().min(2).max(100),
    fanOutWindowMin: pos, fanOutMaxReceivers: z.number().int().min(2).max(100),
    fanInWindowMin: pos, fanInMaxSenders: z.number().int().min(2).max(100),
    amountSpikeMultiplier: z.number().min(1).max(100),
    nightStartHour: z.number().int().min(0).max(23), nightEndHour: z.number().int().min(0).max(23),
    nightMinAmount: z.number().min(0).max(1_000_000), noHistoryLargeAmount: z.number().min(0).max(1_000_000),
  }).partial().strict().optional(),
}).strict();

router.get('/risk', asyncHandler(async (req, res) => res.json({ success: true, data: await getActiveRiskConfig() })));

router.put('/risk', requireRole('ADMIN'), validate({ body: schema }), asyncHandler(async (req, res, next) => {
  const current = await getActiveRiskConfig();
  const weights = { ...current.weights, ...req.body.weights };
  const levels = { ...current.levels, ...req.body.levels };
  const issues = [];
  if (weights.ml + weights.anomaly + weights.rules <= 0) issues.push({ field: 'body.weights', message: 'weights must not all be 0' });
  if (!(levels.medium < levels.high && levels.high < levels.critical)) issues.push({ field: 'body.levels', message: 'must satisfy medium < high < critical' });
  if (issues.length) return next(new (require('../utils/ApiError'))(400, 'VALIDATION_ERROR', 'Invalid risk configuration', issues));
  const { before, after } = await updateRiskConfig(req.body, req.user._id);
  await audit({ req, action: 'RISK_CONFIG_UPDATED', entityType: 'RiskConfig', entityId: after._id,
    before: { version: before.version, weights: before.weights, levels: before.levels, rules: before.rules },
    after: { version: after.version, weights: after.weights, levels: after.levels, rules: after.rules } });
  res.json({ success: true, data: after });
}));

module.exports = router;
