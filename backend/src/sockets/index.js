/**
 * Real-time channel. Browsers connect with their JWT; the server pushes domain events from the event bus.
 * Clients never send business commands over the socket — all writes stay on the validated REST API.
 */
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const logger = require('../config/logger');
const { getRedis } = require('../config/redis');
const User = require('../models/User');
const bus = require('../services/eventBus');

const ROOM = 'analysts';

// Slim payloads: enough to update lists and show a toast; full details are fetched over REST.
const slimTxn = (t) => ({
  _id: t._id, txnRef: t.txnRef, senderVpa: t.senderVpa, receiverVpa: t.receiverVpa, amount: t.amountPaise / 100,
  type: t.type, initiatedAt: t.initiatedAt, scenario: t.scenario,
  assessment: t.assessment && { riskScore: t.assessment.riskScore, riskLevel: t.assessment.riskLevel, mlStatus: t.assessment.mlStatus },
});
const slimAlert = (a) => ({ _id: a._id, transaction: a.transaction, type: a.type, severity: a.severity, status: a.status, createdAt: a.createdAt });
const slimCase = (c) => ({ _id: c._id, caseRef: c.caseRef, status: c.status, disposition: c.disposition });

async function initSockets(httpServer) {
  const io = new Server(httpServer, { cors: { origin: env.CLIENT_ORIGIN, credentials: true }, serveClient: false });

  const redis = getRedis();
  if (redis) {
    const { createAdapter } = require('@socket.io/redis-adapter');
    const sub = redis.duplicate();
    await sub.connect();
    io.adapter(createAdapter(redis, sub));
    logger.info('Socket.IO using Redis adapter');
  }

  io.use(async (socket, next) => {
    try {
      const payload = jwt.verify(socket.handshake.auth?.token || '', env.JWT_SECRET, { algorithms: ['HS256'] });
      const user = await User.findById(payload.sub).lean();
      if (!user || !user.isActive) return next(new Error('UNAUTHENTICATED'));
      socket.data.user = { id: String(user._id), role: user.role };
      socket.data.exp = payload.exp;
      return next();
    } catch {
      return next(new Error('UNAUTHENTICATED'));
    }
  });

  io.on('connection', (socket) => {
    // A socket must not outlive its token: disconnect at expiry (client re-auths via REST on next sign-in).
    const msLeft = socket.data.exp * 1000 - Date.now();
    const timer = setTimeout(() => socket.disconnect(true), Math.max(0, Math.min(msLeft, 2 ** 31 - 1)));
    socket.on('disconnect', () => clearTimeout(timer));
    socket.join(ROOM);
    socket.emit('hello', { serverTime: new Date().toISOString() });
  });

  bus.on('transaction:assessed', (t) => io.to(ROOM).emit('transaction:new', slimTxn(t)));
  bus.on('alert:created', (a) => io.to(ROOM).emit('alert:new', slimAlert(a)));
  bus.on('alert:updated', (a) => io.to(ROOM).emit('alert:updated', slimAlert(a)));
  bus.on('case:updated', (c) => io.to(ROOM).emit('case:updated', slimCase(c)));

  // Disabled users or role changes: drop their sockets immediately.
  bus.on('user:deactivated', (userId) => {
    for (const s of io.of('/').sockets.values()) if (s.data.user?.id === String(userId)) s.disconnect(true);
  });

  return io;
}

module.exports = { initSockets, slimTxn };
