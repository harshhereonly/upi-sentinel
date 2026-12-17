const router = require('express').Router();
const { dbStatus } = require('../config/db');
const mlClient = require('../services/mlClient');
const { redisStatus } = require('../config/redis');

// Liveness of the API + its dependencies. ML being down degrades scoring but does not make the API unhealthy.
router.get('/', async (req, res) => {
  const db = dbStatus();
  const ml = req.query.deep === '1' ? await mlClient.health() : undefined;
  res.status(db === 'connected' ? 200 : 503).json({
    success: db === 'connected',
    data: { service: 'upi-sentinel-backend', db, redis: redisStatus(), ...(ml && { ml }), uptimeSec: Math.round(process.uptime()) },
  });
});

module.exports = router;
