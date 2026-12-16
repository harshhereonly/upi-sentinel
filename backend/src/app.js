const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const pinoHttp = require('pino-http');
const env = require('./config/env');
const logger = require('./config/logger');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));
app.use(express.json({ limit: '100kb' }));
if (env.NODE_ENV !== 'test') app.use(pinoHttp({ logger }));

app.use('/api/health', require('./routes/health.routes'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
