/**
 * Optional Redis connection. Why Redis here (and only here):
 *  - Socket.IO adapter: with 2+ backend instances, an event raised on instance A must reach browsers on instance B.
 *  - Rate limiting: counters must be shared across instances or each instance allows the full quota.
 * With REDIS_URL unset the app runs single-instance with in-memory equivalents.
 */
const { createClient } = require('redis');
const env = require('./env');
const logger = require('./logger');

let client = null;
let ready = Promise.resolve(null);

if (env.REDIS_URL && env.NODE_ENV !== 'test') {
  client = createClient({ url: env.REDIS_URL });
  client.on('error', (err) => logger.error({ err: err.message }, 'Redis error'));
  ready = client.connect().then(() => {
    logger.info('Redis connected');
    return client;
  });
}

const redisStatus = () => (client ? (client.isReady ? 'connected' : 'disconnected') : 'disabled');

module.exports = { getRedis: () => client, redisReady: () => ready, redisStatus };
