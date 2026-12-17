const http = require('http');
const mongoose = require('mongoose');
const app = require('./app');
const env = require('./config/env');
const logger = require('./config/logger');
const { connectDB } = require('./config/db');
const { redisReady, getRedis } = require('./config/redis');
const { initSockets } = require('./sockets');

async function start() {
  try {
    await connectDB();
    await redisReady();
  } catch (err) {
    logger.fatal({ err: err.message }, 'Startup dependency failed');
    process.exit(1);
  }
  const server = http.createServer(app);
  const io = await initSockets(server);
  server.listen(env.PORT, () => logger.info(`Backend listening on http://localhost:${env.PORT}`));

  const shutdown = (sig) => {
    logger.info(`${sig} received, shutting down`);
    io.close();
    server.close(async () => {
      await mongoose.connection.close();
      await getRedis()?.quit().catch(() => {});
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start();
