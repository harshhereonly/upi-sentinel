const request = require('supertest');
const jwt = require('jsonwebtoken');
const env = require('../../src/config/env');
const { app, setup, teardown, reset, makeUser, api, txn } = require('../helpers');

beforeAll(setup);
afterAll(teardown);
beforeEach(reset);

describe('authentication hardening', () => {
  it('rejects tokens signed with another secret, alg "none", or expired', async () => {
    const { user } = await makeUser('ADMIN');
    const forged = jwt.sign({ sub: user._id, role: 'ADMIN' }, 'x'.repeat(40));
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: user._id, role: 'ADMIN' })).toString('base64url')}.`;
    const expired = jwt.sign({ sub: user._id, role: 'ADMIN', exp: Math.floor(Date.now() / 1000) - 10 }, env.JWT_SECRET);
    for (const t of [forged, none, expired]) expect((await api(t).get('/api/transactions')).status).toBe(401);
  });

  it('uses the role from the database, not the token', async () => {
    const { user } = await makeUser('ANALYST');
    const elevated = jwt.sign({ sub: user._id, role: 'ADMIN' }, env.JWT_SECRET, { algorithm: 'HS256' });
    expect((await api(elevated).get('/api/users')).status).toBe(403);
  });

  it('login failures are indistinguishable for unknown email and wrong password', async () => {
    const { user } = await makeUser('ANALYST');
    const a = await request(app).post('/api/auth/login').send({ email: user.email, password: 'WrongPass123' });
    const b = await request(app).post('/api/auth/login').send({ email: 'nobody@test.local', password: 'WrongPass123' });
    expect(a.status).toBe(401);
    expect(b.body).toEqual(a.body);
  });

  it('never returns password hashes', async () => {
    const { token } = await makeUser('ADMIN');
    const body = JSON.stringify((await api(token).get('/api/users')).body) + JSON.stringify((await api(token).get('/api/auth/me')).body);
    expect(body).not.toMatch(/passwordHash|\$2[aby]\$/);
  });

  it('self-registration cannot pick a role', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Eve', email: 'eve@test.local', password: 'Password123', role: 'ADMIN' });
    expect(res.status).toBe(400); // .strict() rejects unknown keys
  });
});

describe('injection and input abuse', () => {
  it('rejects NoSQL operator objects in bodies and queries', async () => {
    expect((await request(app).post('/api/auth/login').send({ email: { $ne: null }, password: { $ne: null } })).status).toBe(400);
    const { token } = await makeUser('ANALYST');
    // Express 5's simple query parser never builds objects: `riskLevel[$ne]` stays a literal, unknown key and is dropped.
    await api(token).post('/api/transactions', txn());
    const all = await api(token).get('/api/transactions');
    const injected = await api(token).get('/api/transactions?riskLevel[$ne]=NONE&riskLevel=CRITICAL');
    expect(injected.status).toBe(200);
    expect(injected.body.data.length).toBeLessThan(all.body.data.length);
  });

  it('treats regex metacharacters in search as literal text', async () => {
    const { token } = await makeUser('ANALYST');
    await api(token).post('/api/transactions', txn());
    const res = await api(token).get(`/api/transactions?q=${encodeURIComponent('.*')}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it('rejects malformed JSON, oversized bodies and invalid ids cleanly', async () => {
    const { token } = await makeUser('ANALYST');
    const bad = await request(app).post('/api/transactions').set('Authorization', `Bearer ${token}`).set('Content-Type', 'application/json').send('{"a":');
    expect(bad.status).toBe(400);
    const big = await api(token).post('/api/transactions', { ...txn(), note: 'x'.repeat(200_000) });
    expect(big.status).toBe(413);
    expect((await api(token).get('/api/transactions/not-an-id')).status).toBe(400);
  });

  it('rejects non-positive, non-finite and absurd amounts', async () => {
    const { token } = await makeUser('ANALYST');
    for (const amount of [0, -5, 'abc', 1e12]) expect((await api(token).post('/api/transactions', txn({ amount }))).status).toBe(400);
  });

  it('does not leak stack traces', async () => {
    const res = await request(app).get('/api/health/../../etc/passwd');
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\.js:\d+/);
  });
});

describe('security headers', () => {
  it('sets helmet headers and hides the framework', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['strict-transport-security']).toBeDefined();
  });
});

describe('fail-safe scoring', () => {
  it('never labels a transaction LOW just because ML is down', async () => {
    const { token } = await makeUser('ANALYST');
    const { ml } = require('../helpers');
    ml.mode = 'error';
    const res = await api(token).post('/api/transactions', txn());
    expect(res.status).toBe(201);
    expect(res.body.data.transaction.assessment.mlStatus).toBe('UNAVAILABLE');
    expect(['MEDIUM', 'HIGH', 'CRITICAL']).toContain(res.body.data.transaction.assessment.riskLevel);
  });
});
