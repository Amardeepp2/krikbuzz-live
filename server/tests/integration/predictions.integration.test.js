import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createUserRepository } from '../../src/repositories/user.repository.js';
import { createMatchRepository } from '../../src/repositories/match.repository.js';
import { createBallRepository } from '../../src/repositories/ball.repository.js';
import { createPredictionRepository } from '../../src/repositories/prediction.repository.js';
import { normalizeDeliveryOutcome } from '../../src/simulator/scoring.js';
import { createTestPrisma, getTestDatabaseUrl, resetTestMatch } from '../helpers/testDb.js';
import { createTestConfig } from '../helpers/inMemoryRepos.js';

const describeIfTestDb = getTestDatabaseUrl() ? describe : describe.skip;

describeIfTestDb('Stage 4 PostgreSQL integration: predictions, locking, concurrency & scoring', () => {
  const prisma = createTestPrisma();
  const userRepository = createUserRepository(prisma);
  const matchRepository = createMatchRepository(prisma);
  const ballRepository = createBallRepository(prisma);
  const predictionRepository = createPredictionRepository(prisma);

  const app = createApp({
    config: createTestConfig(),
    userRepository,
    matchRepository,
    ballRepository,
    predictionRepository,
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function signupFan(label) {
    const email = `pred-${label}-${Date.now()}-${Math.floor(Math.random() * 1000)}@example.com`;
    const res = await request(app).post('/api/auth/signup').send({
      name: `Fan ${label}`,
      email,
      password: 'secure-password-123',
    });
    return { user: res.body.user, token: res.body.token, email };
  }

  it('rejects invalid buckets, late predictions (started over), and enforces 1 prediction per concurrent pair', async () => {
    const match = await resetTestMatch(prisma, { totalOvers: 3 });
    const fan = await signupFan('Concurrent');

    try {
      // Invalid bucket rejected with 400
      const invalid = await request(app)
        .post(`/api/matches/${match.id}/predictions`)
        .set('Authorization', `Bearer ${fan.token}`)
        .send({ innings: 1, over: 1, bucket: '100+' });
      expect(invalid.status).toBe(400);

      // Two simultaneous prediction submissions for the exact same target over (1.2)
      const [r1, r2] = await Promise.all([
        request(app)
          .post(`/api/matches/${match.id}/predictions`)
          .set('Authorization', `Bearer ${fan.token}`)
          .send({ innings: 1, over: 2, bucket: '6-10' }),
        request(app)
          .post(`/api/matches/${match.id}/predictions`)
          .set('Authorization', `Bearer ${fan.token}`)
          .send({ innings: 1, over: 2, bucket: '11+' }),
      ]);

      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);

      const countInDb = await prisma.prediction.count({
        where: { userId: fan.user.id, matchId: match.id, innings: 1, over: 2 },
      });
      expect(countInDb).toBe(1);

      // Bowl 1 delivery in over 1 -> over 1 is now LOCKED
      await ballRepository.persistNextDelivery(match.id, {
        outcome: normalizeDeliveryOutcome({ type: 'run', runs: 1 }),
      });

      const late = await request(app)
        .post(`/api/matches/${match.id}/predictions`)
        .set('Authorization', `Bearer ${fan.token}`)
        .send({ innings: 1, over: 1, bucket: '0-5' });
      expect(late.status).toBe(409);
    } finally {
      await prisma.match.deleteMany({ where: { id: match.id } });
      await prisma.user.deleteMany({ where: { email: fan.email } });
    }
  });

  it('scores an over exactly once even when scored concurrently twice and ranks leaderboard properly', async () => {
    const match = await resetTestMatch(prisma, { totalOvers: 2 });
    const fanExact = await signupFan('Exact');
    const fanAdj = await signupFan('Adjacent');
    const fanMiss = await signupFan('Miss');

    try {
      // All 3 predict over 1 before any delivery occurs
      await request(app)
        .post(`/api/matches/${match.id}/predictions`)
        .set('Authorization', `Bearer ${fanExact.token}`)
        .send({ innings: 1, over: 1, bucket: '6-10' });
      await request(app)
        .post(`/api/matches/${match.id}/predictions`)
        .set('Authorization', `Bearer ${fanAdj.token}`)
        .send({ innings: 1, over: 1, bucket: '0-5' });
      await request(app)
        .post(`/api/matches/${match.id}/predictions`)
        .set('Authorization', `Bearer ${fanMiss.token}`)
        .send({ innings: 1, over: 1, bucket: '11+' });

      // Wait — test exact 0 vs 3 vs 10 by making over 1 total = 4 runs (bucket '0-5')!
      // fanAdj predicted '0-5' -> 10 pts, fanExact predicted '6-10' -> 3 pts, fanMiss predicted '11+' -> 0 pts
      const outcomes = [
        { type: 'run', runs: 1 },
        { type: 'dot' },
        { type: 'run', runs: 2 },
        { type: 'dot' },
        { type: 'run', runs: 1 },
        { type: 'dot' },
      ];
      for (const o of outcomes) {
        await ballRepository.persistNextDelivery(match.id, {
          outcome: normalizeDeliveryOutcome(o),
        });
      }

      // Trigger scoring TWICE concurrently for the exact same completed over!
      const [s1, s2] = await Promise.all([
        predictionRepository.scoreCompletedOver({ matchId: match.id, cycleId: 1, innings: 1, over: 1 }),
        predictionRepository.scoreCompletedOver({ matchId: match.id, cycleId: 1, innings: 1, over: 1 }),
      ]);

      const scoredFlags = [s1.scored, s2.scored].sort();
      expect(scoredFlags).toEqual([false, true]);
      const alreadyFlags = [s1.alreadyScored, s2.alreadyScored].sort();
      expect(alreadyFlags).toEqual([false, true]);

      // Call a 3rd time sequentially -> still idempotent, 0 awarded
      const s3 = await predictionRepository.scoreCompletedOver({
        matchId: match.id,
        cycleId: 1,
        innings: 1,
        over: 1,
      });
      expect(s3.scored).toBe(false);
      expect(s3.alreadyScored).toBe(true);

      const boardRes = await request(app).get(`/api/matches/${match.id}/leaderboard`);
      expect(boardRes.status).toBe(200);
      expect(boardRes.body.leaderboard.map((e) => ({
        userId: e.userId,
        rank: e.rank,
        totalPoints: e.totalPoints,
        correctPredictions: e.correctPredictions,
        accuracy: e.accuracy,
      }))).toEqual([
        { userId: fanAdj.user.id, rank: 1, totalPoints: 10, correctPredictions: 1, accuracy: 100 },
        { userId: fanExact.user.id, rank: 2, totalPoints: 3, correctPredictions: 0, accuracy: 0 },
        { userId: fanMiss.user.id, rank: 3, totalPoints: 0, correctPredictions: 0, accuracy: 0 },
      ]);

      const meRes = await request(app)
        .get(`/api/matches/${match.id}/predictions/me`)
        .set('Authorization', `Bearer ${fanExact.token}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.standing.rank).toBe(2);
      expect(meRes.body.predictions).toHaveLength(1);
    } finally {
      await prisma.match.deleteMany({ where: { id: match.id } });
      await prisma.user.deleteMany({
        where: { email: { in: [fanExact.email, fanAdj.email, fanMiss.email] } },
      });
    }
  });
});
