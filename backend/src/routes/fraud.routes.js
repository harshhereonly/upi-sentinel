const router = require('express').Router();
const c = require('../controllers/transaction.controller');
const v = require('../validators/transaction.validators');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const { fraudAnalytics } = require('../services/analyticsService');

router.post('/predict', validate(v.predict), asyncHandler(c.predict));
router.get('/analytics', asyncHandler(async (req, res) => res.json({ success: true, data: await fraudAnalytics() })));

module.exports = router;
