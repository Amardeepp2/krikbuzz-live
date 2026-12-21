import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createTestConfig } from '../helpers/inMemoryRepos.js';

describe('GET /api/health', () => {
  it('returns 200 and connected status when database is reachable', async () => {
    const app = createApp({
      config: createTestConfig(),
      checkDatabase: async () => ({ connected: true }),
    });

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
    expect(typeof res.body.uptime).toBe('number');
    expect(typeof res.body.timestamp).toBe('string');
  });

  it('returns 503 and disconnected status when database is unreachable', async () => {
    const app = createApp({
      config: createTestConfig(),
      checkDatabase: async () => ({ connected: false }),
    });

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(503);
    expect(res.body.status).toBe('error');
    expect(res.body.database).toBe('disconnected');
    expect(JSON.stringify(res.body)).not.toContain('postgresql://');
  });
});
