import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createUserRepository } from '../../src/repositories/user.repository.js';
import { createMatchRepository } from '../../src/repositories/match.repository.js';
import { createBallRepository } from '../../src/repositories/ball.repository.js';
import { createTestPrisma, getTestDatabaseUrl, resetTestMatch } from '../helpers/testDb.js';
import { createTestConfig } from '../helpers/inMemoryRepos.js';

const describeIfDb = getTestDatabaseUrl() ? describe : describe.skip;

describeIfDb('Stage 1 PostgreSQL integration tests (separate test DB)', () => {
  const prisma = createTestPrisma();
  const userRepository = createUserRepository(prisma);
  const matchRepository = createMatchRepository(prisma);
  const ballRepository = createBallRepository(prisma);

  const app = createApp({
    config: createTestConfig(),
    userRepository,
    matchRepository,
    ballRepository,
    checkDatabase: async () => {
      await prisma.$queryRaw`SELECT 1`;
      return { connected: true };
    },
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('reports database connected on GET /api/health', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
  });

  it('serves match details and scoreboard from the test database', async () => {
    const match = await resetTestMatch(prisma, { id: 'demo-stage1-test' });
    try {
      const res = await request(app).get(`/api/matches/${match.id}`);
      expect(res.status).toBe(200);
      expect(res.body.match.id).toBe(match.id);

      const board = await request(app).get(`/api/matches/${match.id}/scoreboard`);
      expect(board.status).toBe(200);
      expect(board.body.scoreboard.overs).toBe('0.0');
      expect(board.body.scoreboard.runs).toBe(0);
    } finally {
      await prisma.match.deleteMany({ where: { id: match.id } });
    }
  });

  it('enforces unique email and prevents role escalation on signup', async () => {
    const email = `integration-${Date.now()}@example.com`;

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
