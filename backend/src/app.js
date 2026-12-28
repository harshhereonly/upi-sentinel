const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const pinoHttp = require('pino-http');
const env = require('./config/env');
const logger = require('./config/logger');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { requireAuth } = require('./middleware/auth');
const { apiLimiter } = require('./middleware/rateLimit');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', env.TRUST_PROXY_HOPS); // correct client IP behind the reverse proxy (rate limiting, audit)
app.use(helmet());
app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));
app.use(express.json({ limit: '100kb' }));
if (env.NODE_ENV !== 'test') app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/api/health' } }));

app.use('/api', apiLimiter);
app.use('/api/health', require('./routes/health.routes'));
app.use('/api/auth', require('./routes/auth.routes'));

// Everything below requires a valid JWT.
app.use('/api', requireAuth);
app.use('/api/transactions', require('./routes/transactions.routes'));
app.use('/api/fraud', require('./routes/fraud.routes'));
app.use('/api/alerts', require('./routes/alerts.routes'));
app.use('/api/cases', require('./routes/cases.routes'));
app.use('/api/analytics', require('./routes/analytics.routes'));
app.use('/api/model', require('./routes/model.routes'));
app.use('/api/users', require('./routes/users.routes'));
app.use('/api/settings', require('./routes/settings.routes'));
app.use('/api/audit-logs', require('./routes/audit.routes'));

if (env.STATIC_DIR) {
  const dir = path.resolve(env.STATIC_DIR);
  app.use(express.static(dir, { setHeaders: (res, file) => res.setHeader('Cache-Control', /[\\/]assets[\\/]/.test(file) ? 'public, max-age=31536000, immutable' : 'no-store') }));
  app.get(/^\/(?!api(\/|$)|socket\.io(\/|$)|assets\/)/, (req, res) => res.sendFile(path.join(dir, 'index.html'), { headers: { 'Cache-Control': 'no-store' } }));
}

app.use(notFound);
app.use(errorHandler);

module.exports = app;
