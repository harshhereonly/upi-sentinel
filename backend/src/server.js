const http = require('http');
const app = require('./app');
const env = require('./config/env');
const logger = require('./config/logger');
const { connectDB } = require('./config/db');

async function start() {
  try {
    await connectDB();
  } catch (err) {
    logger.fatal({ err: err.message }, 'Could not connect to MongoDB');
    process.exit(1);
  }
  const server = http.createServer(app); // raw http server so Socket.IO can attach in Phase 7
  server.listen(env.PORT, () => logger.info(`Backend listening on http://localhost:${env.PORT}`));

  const shutdown = (sig) => {
    logger.info(`${sig} received, shutting down`);
    server.close(() => require('mongoose').connection.close().then(() => process.exit(0)));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start();
