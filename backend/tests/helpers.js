const http = require('http');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../src/app');
const { connectDB } = require('../src/config/db');
const User = require('../src/models/User');
const mlClient = require('../src/services/mlClient');
const { clearRiskConfigCache } = require('../src/services/riskConfigService');

// Stub ML service: `mode` controls behaviour per test.
const ml = { mode: 'low', server: null, calls: 0 };
function startMlStub() {
  ml.server = http.createServer((req, res) => {
    ml.calls += 1;
    if (ml.mode === 'error') { res.writeHead(500); return res.end('boom'); }
    if (ml.mode === 'slow') return setTimeout(() => res.end('{}'), 2000);
    const p = ml.mode === 'high' ? 0.999 : 0.01;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ fraud_probability: p, above_threshold: p >= 0.99, threshold: 0.99, threshold_high_recall: 0.75,
      anomaly_score: ml.mode === 'high' ? 0.9 : 0.1, top_features: [{ feature: 'hour_of_day', value: 3, contribution: 1.2 }],
      model_version: 'test-model', algorithm: 'xgboost', latency_ms: 1 }));
  });
  return new Promise((r) => ml.server.listen(5999, r));
}

async function setup() {
  await connectDB();
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  await startMlStub();
}

async function teardown() {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await new Promise((r) => ml.server.close(r));
}

function reset() {
  ml.mode = 'low';
  mlClient.resetBreaker();
  clearRiskConfigCache();
}

async function makeUser(role = 'ANALYST', email = `${role.toLowerCase()}${Date.now()}${Math.random()}@test.local`) {
  const password = 'Password123';
  await User.create({ name: `${role} user`, email, role, passwordHash: await bcrypt.hash(password, 4) });
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return { token: res.body.data.token, user: res.body.data.user };
}

const api = (token) => ({
  get: (url) => request(app).get(url).set('Authorization', `Bearer ${token}`),
  post: (url, body) => request(app).post(url).set('Authorization', `Bearer ${token}`).send(body),
  patch: (url, body) => request(app).patch(url).set('Authorization', `Bearer ${token}`).send(body),
  put: (url, body) => request(app).put(url).set('Authorization', `Bearer ${token}`).send(body),
});

const txn = (over = {}) => ({ senderVpa: 'alice@simbank', receiverVpa: 'bob@demopay', amount: 1500, type: 'P2P', ...over });

module.exports = { app, ml, setup, teardown, reset, makeUser, api, txn };
