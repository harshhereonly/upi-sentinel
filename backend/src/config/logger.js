const pino = require('pino');
const env = require('./env');

// pino-http logs request headers; a logged bearer token could be replayed by anyone who can read the logs.
const options = {
  level: { production: 'info', test: 'silent' }[env.NODE_ENV] ?? 'debug',
  redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-internal-key"]', 'res.headers["set-cookie"]'],
};

module.exports = pino(options);
module.exports.options = options;
