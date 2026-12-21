import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { disconnectPrisma, getPrismaClient } from '../../src/config/prisma.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const testDbUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
const describeIfDb = testDbUrl ? describe : describe.skip;

describeIfDb('PostgreSQL integration tests (Stage 1)', () => {
  afterAll(async () => {
    await disconnectPrisma();
  });

  it('reports database connected on GET /api/health', async () => {
    const app = createApp();
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
  });

  it('contains seeded demo match with id "demo"', async () => {
    const app = createApp();
    const res = await request(app).get('/api/matches/demo');

    expect(res.status).toBe(200);
    expect(res.body.match.id).toBe('demo');
  });

  it('enforces unique email and allows clean cleanup', async () => {
    const prisma = getPrismaClient();
    const email = `integration-${Date.now()}@example.com`;
    const app = createApp();

    const first = await request(app).post('/api/auth/signup').send({
      name: 'Integration Fan',
      email,
      password: 'integration-password-123',
      role: 'ADMIN',
    });

    try {
      expect(first.status).toBe(201);
      expect(first.body.user.role).toBe('fan');

      const second = await request(app).post('/api/auth/signup').send({
        name: 'Duplicate Fan',
        email,
        password: 'integration-password-123',
      });
      expect(second.status).toBe(409);
    } finally {
      await prisma.user.deleteMany({ where: { email } });
    }
  });
});
