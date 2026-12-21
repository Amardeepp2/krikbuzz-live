import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { createInMemoryUserRepository, createTestConfig } from '../helpers/inMemoryRepos.js';

describe('Security, rate limiting, and config validation', () => {
  it('sets Helmet security headers and hides x-powered-by', async () => {
    const app = createApp({
      config: createTestConfig(),
      checkDatabase: async () => ({ connected: true }),
    });

    const res = await request(app).get('/api/health');

    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('returns 404 JSON envelope for unknown routes', async () => {
    const app = createApp({ config: createTestConfig() });

    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 400 on malformed JSON body', async () => {
    const app = createApp({ config: createTestConfig() });

    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "bad"');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('rate limits repeated auth attempts', async () => {
    const app = createApp({
      config: createTestConfig({
        authRateLimit: { windowMs: 60_000, max: 2 },
      }),
      userRepository: createInMemoryUserRepository(),
    });

    const r1 = await request(app).post('/api/auth/login').send({ email: 'a@b.com', password: 'x' });
    const r2 = await request(app).post('/api/auth/login').send({ email: 'a@b.com', password: 'x' });
    const r3 = await request(app).post('/api/auth/login').send({ email: 'a@b.com', password: 'x' });

    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe('RATE_LIMITED');
  });

  it('rejects weak JWT_SECRET and never leaks secret values in error messages', () => {
    expect(() =>
      loadConfig({
        DATABASE_URL: 'postgresql://secret-user:super-secret@localhost/db',
        JWT_SECRET: 'too-short-secret',
      }),
    ).toThrowError(/JWT_SECRET/);

    try {
      loadConfig({
        DATABASE_URL: 'postgresql://secret-user:super-secret@localhost/db',
        JWT_SECRET: 'too-short-secret',
      });
    } catch (err) {
      expect(err.message).not.toContain('too-short-secret');
      expect(err.message).not.toContain('super-secret');
    }
  });
});
