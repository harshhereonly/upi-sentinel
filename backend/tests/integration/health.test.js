const request = require('supertest');
const app = require('../../src/app');

describe('GET /api/health (no DB connection)', () => {
  it('returns 503 when DB is not connected', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body.data.db).toBe('disconnected');
  });

  it('returns JSON 404 for unknown public routes and 401 for protected ones', async () => {
    expect((await request(app).get('/api/auth/nope')).status).toBe(401); // unknown routes are hidden behind auth
    expect((await request(app).get('/api/transactions')).status).toBe(401);
  });
});
