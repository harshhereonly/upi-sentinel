const router = require('express').Router();
const ModelVersion = require('../models/ModelVersion');
const asyncHandler = require('../utils/asyncHandler');
const { modelPerformance } = require('../services/analyticsService');

router.get('/versions', asyncHandler(async (req, res) => {
  const versions = await ModelVersion.find().select('-globalFeatureImportance -metrics.model_comparison_validation').sort({ trainedAt: -1 }).lean();
  res.json({ success: true, data: versions });
}));
router.get('/performance', asyncHandler(async (req, res) => res.json({ success: true, data: await modelPerformance() })));

module.exports = router;
