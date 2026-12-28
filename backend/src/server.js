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

  if (env.KEEP_AWAKE_URL) {
    const ping = () => fetch(`${env.KEEP_AWAKE_URL}/api/health`, { signal: AbortSignal.timeout(30_000) })
      .catch((err) => logger.warn({ err: err.message }, 'Keep-awake ping failed'));
    setInterval(ping, env.KEEP_AWAKE_MINUTES * 60_000).unref();
  }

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
