const { rateLimit } = require('express-rate-limit');
const env = require('../config/env');

// In-memory store is fine for one instance; Phase 7 moves this to Redis for multi-instance deployments.
const make = (windowMs, limit, message) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    handler: (req, res) => res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message } }),
  });

module.exports = {
  apiLimiter: make(15 * 60 * 1000, 600, 'Too many requests, slow down'),
  authLimiter: make(15 * 60 * 1000, 10, 'Too many authentication attempts, try again later'),
  simulateLimiter: make(60 * 1000, 10, 'Too many simulation requests'),
};
