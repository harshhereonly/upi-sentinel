const router = require('express').Router();
const { z } = require('zod');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const svc = require('../services/analyticsService');
const { computeDrift } = require('../services/driftService');
const network = require('../services/networkService');

const vpa = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{2,64}@[a-z0-9]{2,32}$/, 'must look like name@bank');
const hours = z.coerce.number().int().min(1).max(24 * 30);

router.get('/overview', asyncHandler(async (req, res) => res.json({ success: true, data: await svc.overview() })));
router.get('/trends', validate({ query: z.object({ days: z.coerce.number().int().min(1).max(90).default(14), granularity: z.enum(['day', 'hour']).default('day') }) }),
  asyncHandler(async (req, res) => res.json({ success: true, data: await svc.trends(req.query.days, req.query.granularity) })));
router.get('/risk-distribution', asyncHandler(async (req, res) => res.json({ success: true, data: await svc.riskDistribution() })));
router.get('/model-performance', asyncHandler(async (req, res) => res.json({ success: true, data: await svc.modelPerformance() })));

router.get('/drift', validate({ query: z.object({ window: z.coerce.number().int().min(50).max(5000).default(500) }) }),
  asyncHandler(async (req, res) => res.json({ success: true, data: await computeDrift(req.query.window) })));
router.get('/network', validate({ query: z.object({ hours: hours.default(24) }) }),
  asyncHandler(async (req, res) => res.json({ success: true, data: await network.hubs(req.query.hours) })));
router.get('/network/:vpa', validate({ params: z.object({ vpa }), query: z.object({ hours: hours.default(168) }) }),
  asyncHandler(async (req, res) => res.json({ success: true, data: await network.egoNetwork(req.params.vpa, req.query.hours) })));

module.exports = router;
