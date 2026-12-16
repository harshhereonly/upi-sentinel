const router = require('express').Router();
const { dbStatus } = require('../config/db');

router.get('/', (req, res) => {
  const db = dbStatus();
  res.status(db === 'connected' ? 200 : 503).json({
    success: db === 'connected',
    data: { service: 'upi-sentinel-backend', db, uptimeSec: Math.round(process.uptime()) },
  });
});

module.exports = router;
