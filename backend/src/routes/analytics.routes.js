const router = require('express').Router();
const { z } = require('zod');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const svc = require('../services/analyticsService');

router.get('/overview', asyncHandler(async (req, res) => res.json({ success: true, data: await svc.overview() })));
router.get('/trends', validate({ query: z.object({ days: z.coerce.number().int().min(1).max(90).default(14), granularity: z.enum(['day', 'hour']).default('day') }) }),
  asyncHandler(async (req, res) => res.json({ success: true, data: await svc.trends(req.query.days, req.query.granularity) })));
router.get('/risk-distribution', asyncHandler(async (req, res) => res.json({ success: true, data: await svc.riskDistribution() })));
router.get('/model-performance', asyncHandler(async (req, res) => res.json({ success: true, data: await svc.modelPerformance() })));

module.exports = router;
