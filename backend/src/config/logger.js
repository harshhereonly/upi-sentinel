const pino = require('pino');
const env = require('./env');

module.exports = pino({ level: { production: 'info', test: 'silent' }[env.NODE_ENV] ?? 'debug' });
