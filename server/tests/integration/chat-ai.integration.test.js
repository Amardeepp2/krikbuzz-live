import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createUserRepository } from '../../src/repositories/user.repository.js';
import { createMatchRepository } from '../../src/repositories/match.repository.js';
import { createBallRepository } from '../../src/repositories/ball.repository.js';
import { createChatRepository } from '../../src/repositories/chat.repository.js';
import { createUserChatRateLimiter } from '../../src/middleware/chatRateLimit.middleware.js';
import { createCommentaryWorker } from '../../src/jobs/commentaryWorker.js';
import { normalizeDeliveryOutcome } from '../../src/simulator/scoring.js';
import { REFUSAL_MESSAGE } from '../../src/ai/askMatch.js';
import { createTestPrisma, getTestDatabaseUrl, resetTestMatch } from '../helpers/testDb.js';
import { createTestConfig } from '../helpers/inMemoryRepos.js';

const describeIfTestDb = getTestDatabaseUrl() ? describe : describe.skip;

describeIfTestDb('Stage 5 PostgreSQL integration: fan chat, rate limiting, moderation, commentary & Ask AI', () => {
  const prisma = createTestPrisma();
  const userRepository = createUserRepository(prisma);
  const matchRepository = createMatchRepository(prisma);
  const ballRepository = createBallRepository(prisma);
  const chatRepository = createChatRepository(prisma);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function setupAppAndFan() {
    const broadcastEvents = [];
    const wsHub = {
      publishEvent(matchId, payload) {
        broadcastEvents.push({ matchId, payload });
      },
    };
    const app = createApp({
      config: createTestConfig(),
      userRepository,
      matchRepository,
      ballRepository,
      chatRepository,
      wsHub,
      chatRateLimiter: createUserChatRateLimiter({ maxMessages: 5, windowMs: 10_000 }),
      aiProvider: { isConfigured: false },
    });

    const email = `chat-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`;
    const signup = await request(app).post('/api/auth/signup').send({
      name: 'Chat Fan',
      email,
      password: 'secure-password-123',
    });

    return {
      app,
      wsHub,
      broadcastEvents,
      token: signup.body.token,
      user: signup.body.user,
      email,
    };
  }

  it('rejects empty/overlength chat, rejects abuse with 422 without persisting or broadcasting, and allows banter', async () => {
    const match = await resetTestMatch(prisma, { totalOvers: 2 });
    const ctx = await setupAppAndFan();

    try {
      const empty = await request(ctx.app)
        .post(`/api/matches/${match.id}/chat`)
        .set('Authorization', `Bearer ${ctx.token}`)
        .send({ text: '   ' });
      expect(empty.status).toBe(400);

      const tooLong = await request(ctx.app)
        .post(`/api/matches/${match.id}/chat`)
        .set('Authorization', `Bearer ${ctx.token}`)
        .send({ text: 'x'.repeat(501) });
      expect(tooLong.status).toBe(400);

      // Abusive message -> 422, NEVER persisted or broadcast!
      const abusive = await request(ctx.app)
        .post(`/api/matches/${match.id}/chat`)
        .set('Authorization', `Bearer ${ctx.token}`)
        .send({ text: 'I will kill you after this over' });
      expect(abusive.status).toBe(422);
      expect(abusive.body.error.code).toBe('MODERATION_REJECTED');

      const dbAfterAbuse = await prisma.chatMessage.count({ where: { matchId: match.id } });
      expect(dbAfterAbuse).toBe(0);
      expect(ctx.broadcastEvents).toHaveLength(0);

      // Valid passionate cricket banter -> 201, persisted and broadcast!
      const ok = await request(ctx.app)
        .post(`/api/matches/${match.id}/chat`)
        .set('Authorization', `Bearer ${ctx.token}`)
        .send({ text: 'What a shot! Terrible bowling today!' });
      expect(ok.status).toBe(201);
      expect(ok.body.message.userName).toBe('Chat Fan');

      const list = await request(ctx.app).get(`/api/matches/${match.id}/chat?limit=10`);
      expect(list.status).toBe(200);
      expect(list.body.messages).toHaveLength(1);
      expect(ctx.broadcastEvents).toHaveLength(1);
      expect(ctx.broadcastEvents[0].payload.type).toBe('chat');
    } finally {
      await prisma.match.deleteMany({ where: { id: match.id } });
      await prisma.user.deleteMany({ where: { email: ctx.email } });
    }
  });

  it('rejects a 6th chat message within 10 seconds with HTTP 429', async () => {
    const match = await resetTestMatch(prisma, { totalOvers: 2 });
    const ctx = await setupAppAndFan();

    try {
      const statuses = [];
      for (let i = 1; i <= 6; i += 1) {
        const res = await request(ctx.app)
          .post(`/api/matches/${match.id}/chat`)
          .set('Authorization', `Bearer ${ctx.token}`)
          .send({ text: `Cheer number ${i}!` });
        statuses.push(res.status);
      }

      expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
    } finally {
      await prisma.match.deleteMany({ where: { id: match.id } });
      await prisma.user.deleteMany({ where: { email: ctx.email } });
    }
  });

  it('keeps flowing and persists FALLBACK commentary when AI times out, and deduplicates per ball', async () => {
    const match = await resetTestMatch(prisma, { totalOvers: 2 });
    const events = [];
    const wsHub = { publishEvent: (m, p) => events.push({ m, p }) };

    const failingAiProvider = {
      isConfigured: true,
      generateText: async () => {
        throw new Error('AbortError: timeout exceeded');
      },
    };

    const worker = createCommentaryWorker({
      prisma,
      aiProvider: failingAiProvider,
      wsHub,
    });

    try {
      // Persist 3 balls without any delay even while AI provider always fails
      const balls = [];
      for (const runs of [4, 0, 6]) {
        const saved = await ballRepository.persistNextDelivery(match.id, {
          outcome: normalizeDeliveryOutcome(runs === 0 ? { type: 'dot' } : { type: 'run', runs }),
        });
        balls.push(saved.ball);
        await worker.generateForBall(saved.ball);
      }

      // Calling twice for the same ball must NOT duplicate AICommentary
      await worker.generateForBall(balls[0]);

      const commentaries = await prisma.aICommentary.findMany({
        where: { ballId: { in: balls.map((b) => b.id) } },
      });
      expect(commentaries).toHaveLength(3);
      expect(commentaries.every((c) => c.status === 'FALLBACK')).toBe(true);
      expect(events.filter((e) => e.p.type === 'commentary')).toHaveLength(3);
    } finally {
      await prisma.match.deleteMany({ where: { id: match.id } });
    }
  });

  it('answers Ask the Match using live PostgreSQL facts and refuses unsupported questions', async () => {
    const match = await resetTestMatch(prisma, { totalOvers: 2 });
    const ctx = await setupAppAndFan();

    try {
      await ballRepository.persistNextDelivery(match.id, {
        outcome: normalizeDeliveryOutcome({ type: 'run', runs: 4 }),
      });
      await ballRepository.persistNextDelivery(match.id, {
        outcome: normalizeDeliveryOutcome({ type: 'run', runs: 6 }),
      });

      const scoreRes = await request(ctx.app)
        .post(`/api/matches/${match.id}/ask`)
        .send({ question: 'What is the current score?' });
      expect(scoreRes.status).toBe(200);
      expect(scoreRes.body.answer).toContain('10/0');
      expect(scoreRes.body.grounded).toBe(true);

      const refused = await request(ctx.app)
        .post(`/api/matches/${match.id}/ask`)
        .send({ question: 'Will it rain during the match?' });
      expect(refused.status).toBe(200);
      expect(refused.body.answer).toBe(REFUSAL_MESSAGE);
    } finally {
      await prisma.match.deleteMany({ where: { id: match.id } });
      await prisma.user.deleteMany({ where: { email: ctx.email } });
    }
  });
});
