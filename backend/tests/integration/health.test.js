process.env.NODE_ENV = 'test';
const request = require('supertest');
const app = require('../../src/app');

describe('GET /api/health', () => {
  it('returns 503 when DB is not connected', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body.data.db).toBe('disconnected');
  });

  it('returns JSON 404 for unknown routes', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
