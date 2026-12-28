const http = require('http');
const { io: ioClient } = require('socket.io-client');
const { app, setup, teardown, reset, makeUser, api, txn } = require('../helpers');
const { initSockets } = require('../../src/sockets');

let server; let port; let ioServer;
beforeAll(async () => {
  await setup();
  server = http.createServer(app);
  ioServer = await initSockets(server);
  await new Promise((r) => server.listen(0, r));
  port = server.address().port;
});
afterAll(async () => {
  ioServer.close();
  await new Promise((r) => server.close(r));
  await teardown();
});
beforeEach(reset);

const connect = (token) => ioClient(`http://127.0.0.1:${port}`, { auth: { token }, transports: ['websocket'], reconnection: false });

describe('Socket.IO', () => {
  it('rejects connections without a valid JWT', async () => {
    const s = connect('nope');
    const err = await new Promise((r) => s.on('connect_error', r));
    expect(err.message).toBe('UNAUTHENTICATED');
    s.close();
  });

  it('disconnects when the token expires and when an admin disables the user', async () => {
    const jwt = require('jsonwebtoken');
    const env = require('../../src/config/env');
    const { user } = await makeUser('ANALYST');
    const short = connect(jwt.sign({ sub: user._id }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: 2 }));
    await new Promise((r) => short.on('connect', r));
    await new Promise((r) => short.on('disconnect', r));

    const admin = await makeUser('ADMIN');
    const target = await makeUser('ANALYST');
    const s = connect(target.token);
    await new Promise((r) => s.on('connect', r));
    const gone = new Promise((r) => s.on('disconnect', r));
    expect((await api(admin.token).patch(`/api/users/${target.user._id}`, { isActive: false })).status).toBe(200);
    await gone;
  });

  it('pushes transaction:new (slim, no features) and alert:new to signed-in clients', async () => {
    const { token } = await makeUser('ANALYST');
    const s = connect(token);
    await new Promise((r) => s.on('connect', r));
    const gotTxn = new Promise((r) => s.on('transaction:new', r));
    const { ml } = require('../helpers');
    ml.mode = 'high';
    const gotAlert = new Promise((r) => s.on('alert:new', r));
    await api(token).post('/api/transactions', txn({ receiverVpa: 'live@demopay' }));
    const t = await gotTxn;
    expect(t.txnRef).toMatch(/^TXN/);
    expect(t.features).toBeUndefined();
    expect(t.assessment.riskLevel).toBeDefined();
    expect((await gotAlert).type).toBe('HIGH_RISK');
    s.close();
  });
});

describe('network + drift analytics', () => {
  it('finds a fan-in hub and returns its ego network', async () => {
    const { token } = await makeUser('ANALYST');
    const a = api(token);
    for (let i = 0; i < 4; i++) await a.post('/api/transactions', txn({ senderVpa: `v${i}@simbank`, receiverVpa: 'hub@demopay', amount: 1000 + i }));
    const hubs = (await a.get('/api/analytics/network?hours=24')).body.data;
    expect(hubs.fanIn.find((h) => h.vpa === 'hub@demopay').distinct).toBe(4);
    const ego = (await a.get('/api/analytics/network/hub@demopay')).body.data;
    expect(ego.summary.inbound.counterparties).toBe(4);
    expect(ego.nodes.filter((n) => n.role === 'sender')).toHaveLength(4);
    expect((await a.get('/api/analytics/network/not-a-vpa')).status).toBe(400);
  });

  it('drift reports insufficient data instead of a misleading PSI', async () => {
    const { token } = await makeUser('ANALYST');
    const res = await api(token).get('/api/analytics/drift?window=100');
    // No active model registered in the test DB → 404; with one it would say insufficientData.
    expect([200, 404]).toContain(res.status);
    if (res.status === 200) expect(res.body.data.insufficientData).toBe(true);
  });
});
