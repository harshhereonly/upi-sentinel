const request = require('supertest');
const { app, setup, teardown, reset, makeUser, api } = require('../helpers');

beforeAll(setup);
afterAll(teardown);
beforeEach(reset);

describe('auth', () => {
  const body = { name: 'New Analyst', email: 'new@test.local', password: 'Password123' };

  it('registers as ANALYST only, never ADMIN', async () => {
    const res = await request(app).post('/api/auth/register').send({ ...body });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('ANALYST');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    const sneaky = await request(app).post('/api/auth/register').send({ ...body, email: 'x@test.local', role: 'ADMIN' });
    expect(sneaky.status).toBe(400); // unknown field rejected by .strict()
  });

  it('rejects duplicate email and weak password', async () => {
    expect((await request(app).post('/api/auth/register').send(body)).status).toBe(409);
    const weak = await request(app).post('/api/auth/register').send({ ...body, email: 'w@test.local', password: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('logs in, returns same error for wrong password and unknown user', async () => {
    const ok = await request(app).post('/api/auth/login').send({ email: body.email, password: body.password });
    expect(ok.status).toBe(200);
    const bad = await request(app).post('/api/auth/login').send({ email: body.email, password: 'WrongPass123' });
    const unknown = await request(app).post('/api/auth/login').send({ email: 'ghost@test.local', password: 'WrongPass123' });
    expect(bad.status).toBe(401);
    expect(unknown.body.error).toEqual(bad.body.error);
  });

  it('GET /me requires a valid token', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', 'Bearer garbage')).status).toBe(401);
    const { token, user } = await makeUser();
    const me = await api(token).get('/api/auth/me');
    expect(me.body.data.email).toBe(user.email);
  });

  it('enforces roles: analyst cannot manage users or settings, admin can', async () => {
    const analyst = await makeUser('ANALYST');
    const admin = await makeUser('ADMIN');
    expect((await api(analyst.token).get('/api/users')).status).toBe(403);
    expect((await api(analyst.token).put('/api/settings/risk', { levels: { high: 65 } })).status).toBe(403);
    expect((await api(admin.token).get('/api/users')).status).toBe(200);
    const upd = await api(admin.token).put('/api/settings/risk', { levels: { high: 65 } });
    expect(upd.status).toBe(200);
    expect(upd.body.data.version).toBe(2);
    expect((await api(admin.token).put('/api/settings/risk', { levels: { high: 10 } })).status).toBe(400); // medium < high violated
  });

  it('deactivated users are locked out immediately', async () => {
    const admin = await makeUser('ADMIN');
    const victim = await makeUser('ANALYST');
    await api(admin.token).patch(`/api/users/${victim.user._id}`, { isActive: false });
    expect((await api(victim.token).get('/api/auth/me')).status).toBe(401);
    expect((await api(admin.token).get('/api/audit-logs?action=USER_UPDATED')).body.data.length).toBe(1);
  });
});
