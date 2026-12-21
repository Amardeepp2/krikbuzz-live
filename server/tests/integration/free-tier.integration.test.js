import { afterAll, describe, expect, it } from 'vitest';
import { createAiUsageRepository } from '../../src/repositories/aiUsage.repository.js';
import { createBallRepository } from '../../src/repositories/ball.repository.js';
import { createMatchRepository } from '../../src/repositories/match.repository.js';
import { createAiProvider } from '../../src/ai/provider.js';
import { createCommentaryWorker } from '../../src/jobs/commentaryWorker.js';
import { createRetentionJob } from '../../src/jobs/retentionJob.js';
import { createMatchSimulator } from '../../src/simulator/matchSimulator.js';
import { createMatchStateCache } from '../../src/services/matchCache.js';
import { normalizeDeliveryOutcome } from '../../src/simulator/scoring.js';
import { createTestPrisma, getTestDatabaseUrl, resetTestMatch } from '../helpers/testDb.js';

const describeIfTestDb = getTestDatabaseUrl() ? describe : describe.skip;

describeIfTestDb('Free-tier PostgreSQL integration: persistent quotas, batching, retention & crash resume', () => {
  const prisma = createTestPrisma();
  const ballRepository = createBallRepository(prisma);
  const matchRepository = createMatchRepository(prisma);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('persists daily AI quotas in PostgreSQL across restarts and enforces caps strictly', async () => {
    const testDay = `2099-01-${String(Math.floor(Math.random() * 28) + 1).padStart(2, '0')}`;
    const repo1 = createAiUsageRepository(prisma);

    try {
      // Simulate consuming 2 of 2 allowed calls for feature 'ask' on provider 'groq'
      const c1 = await repo1.tryConsume({
        day: testDay, provider: 'groq', feature: 'ask', providerLimit: 100, featureLimit: 2,
      });
      const c2 = await repo1.tryConsume({
        day: testDay, provider: 'groq', feature: 'ask', providerLimit: 100, featureLimit: 2,
      });
      expect(c1.allowed).toBe(true);
      expect(c2.allowed).toBe(true);

      // Simulate server restart: brand-new repository instance reads from PostgreSQL!
      const repo2 = createAiUsageRepository(prisma);
      const c3 = await repo2.tryConsume({
        day: testDay, provider: 'groq', feature: 'ask', providerLimit: 100, featureLimit: 2,
      });
      expect(c3.allowed).toBe(false);
      expect(c3.reason).toBe('FEATURE_DAILY_LIMIT');

      const summary = await repo2.getSummary(testDay);
      expect(summary.providers.groq).toBe(2);
      expect(summary.features.ask).toBe(2);
    } finally {
      await prisma.aiDailyUsage.deleteMany({ where: { day: testDay } });
    }
  });

  it('batches 10 balls per AI commentary call ONLY while clients are connected', async () => {
    const match = await resetTestMatch(prisma, { totalOvers: 5 });
    let aiCalls = 0;
    let connectedClients = 0;

    const mockedProvider = createAiProvider(
      {
        provider: 'groq',
        groqApiKey: 'mock-key',
        maxRpm: 30,
      },
      {
        fetchImpl: async (_url, init) => {
          aiCalls += 1;
          const body = JSON.parse(init.body);
          const inputBalls = JSON.parse(body.messages[1].content);
          const output = inputBalls.map((b) => ({ seq: b.seq, text: `AI line for seq ${b.seq}` }));
          return {
            ok: true,
            status: 200,
            json: async () => ({
              choices: [{ message: { content: JSON.stringify(output) } }],
            }),
          };
        },
      },
    );

    const events = [];
    const wsHub = {
      getConnectionCount: () => connectedClients,
      publishEvent: (_m, p) => events.push(p),
    };

    const worker = createCommentaryWorker({
      prisma,
      aiProvider: mockedProvider,
      wsHub,
      batchSize: 10,
    });

    try {
      // 1) NO clients connected -> 10 balls -> 0 AI calls, all persisted as FALLBACK
      for (let i = 0; i < 10; i += 1) {
        const saved = await ballRepository.persistNextDelivery(match.id, {
          outcome: normalizeDeliveryOutcome({ type: 'run', runs: 1 }),
        });
        await worker.generateForBall(saved.ball);
      }
      expect(aiCalls).toBe(0);

      // 2) Client connects -> next 10 balls -> EXACTLY 1 batched AI call!
      connectedClients = 1;
      const batchBalls = [];
      for (let i = 0; i < 10; i += 1) {
        const saved = await ballRepository.persistNextDelivery(match.id, {
          outcome: normalizeDeliveryOutcome({ type: 'run', runs: 2 }),
        });
        batchBalls.push(saved.ball);
        await worker.generateForBall(saved.ball);
      }
      expect(aiCalls).toBe(1);

      const generatedRows = await prisma.aICommentary.findMany({
        where: { ballId: { in: batchBalls.map((b) => b.id) } },
      });
      expect(generatedRows).toHaveLength(10);
      expect(generatedRows.every((r) => r.status === 'GENERATED')).toBe(true);
    } finally {
      await prisma.match.deleteMany({ where: { id: match.id } });
    }
  });

  it('retains active cycle and recent balls while pruning expired >7-day old balls and reports DB size', async () => {
    const match = await resetTestMatch(prisma, { totalOvers: 2 });
    const oldDate = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);

    try {
      await prisma.match.update({
        where: { id: match.id },
        data: { currentCycle: 2, lastSeq: 2 },
      });

      // Expired ball from cycle 1 (8 days old) -> SHOULD BE DELETED
      await prisma.ball.create({
        data: {
          matchId: match.id, seq: 1, cycleId: 1, innings: 1, over: 1, ball: 1,
          batter: 'A. Sharma', bowler: 'D. Chahar', batsmanRuns: 4, extras: 0, totalRuns: 4,
          isLegal: true, wicket: false, commentary: 'Old ball', createdAt: oldDate,
        },
      });
      // Active cycle ball -> MUST BE KEPT
      await prisma.ball.create({
        data: {
          matchId: match.id, seq: 2, cycleId: 2, innings: 1, over: 1, ball: 1,
          batter: 'A. Sharma', bowler: 'D. Chahar', batsmanRuns: 1, extras: 0, totalRuns: 1,
          isLegal: true, wicket: false, commentary: 'Current ball',
        },
      });

      const retention = createRetentionJob({ prisma, retentionDays: 7, sizeLimitMb: 500 });
      const result = await retention.cleanupNow();

      expect(result.deletedBalls).toBeGreaterThanOrEqual(1);
      expect(result.dbSizeMb).toBeGreaterThan(0);
      expect(result.dbSizeMb).toBeLessThan(500);
      expect(result.withinLimit).toBe(true);

      const remaining = await prisma.ball.findMany({ where: { matchId: match.id } });
      expect(remaining.map((b) => b.seq)).toEqual([2]);
    } finally {
      await prisma.match.deleteMany({ where: { id: match.id } });
    }
  });

  it('resumes simulator and match cache seamlessly from last saved ball after crash/restart', async () => {
    const match = await resetTestMatch(prisma, { totalOvers: 2 });

    try {
      const sim1 = createMatchSimulator({ matchId: match.id, ballRepository, matchRepository });
      await sim1.tickOnce({ outcome: normalizeDeliveryOutcome({ type: 'run', runs: 4 }) });
      await sim1.tickOnce({ outcome: normalizeDeliveryOutcome({ type: 'run', runs: 6 }) });
      sim1.stop();

      // Brand-new cache + brand-new simulator after simulated crash/restart
      const cache2 = createMatchStateCache({ matchRepository, ballRepository });
      const hydrated = await cache2.getMatchState(match.id);
      expect(hydrated.scoreboard.runs).toBe(10);
      expect(hydrated.scoreboard.overs).toBe('0.2');
      expect(hydrated.match.lastSeq).toBe(2);

      const sim2 = createMatchSimulator({ matchId: match.id, ballRepository, matchRepository });
      const next = await sim2.tickOnce({ outcome: normalizeDeliveryOutcome({ type: 'run', runs: 1 }) });
      cache2.applyCommittedBall(next);

      expect(next.ball.seq).toBe(3);
      expect((await cache2.getMatchState(match.id)).scoreboard.runs).toBe(11);
      expect((await cache2.getMatchState(match.id)).scoreboard.overs).toBe('0.3');
      sim2.stop();
    } finally {
      await prisma.match.deleteMany({ where: { id: match.id } });
    }
  });
});
