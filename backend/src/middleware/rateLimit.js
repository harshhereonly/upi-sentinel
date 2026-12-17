const { rateLimit } = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');
const env = require('../config/env');
const { getRedis } = require('../config/redis');

// Shared Redis store when available (multi-instance safe), in-memory otherwise.
const store = (prefix) => {
  const redis = getRedis();
  return redis ? new RedisStore({ sendCommand: (...args) => redis.sendCommand(args), prefix: `rl:${prefix}:` }) : undefined;
};

const make = (name, windowMs, limit, message) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: store(name),
    skip: () => env.NODE_ENV === 'test' || env.RATE_LIMIT_DISABLED,
    handler: (req, res) => res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message } }),
  });

module.exports = {
  apiLimiter: make('api', 15 * 60 * 1000, 600, 'Too many requests, slow down'),
  authLimiter: make('auth', 15 * 60 * 1000, 10, 'Too many authentication attempts, try again later'),
  simulateLimiter: make('sim', 60 * 1000, 10, 'Too many simulation requests'),
};
