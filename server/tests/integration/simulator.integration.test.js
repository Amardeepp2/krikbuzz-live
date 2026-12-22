import { afterAll, describe, expect, it } from 'vitest';
import { createBallRepository } from '../../src/repositories/ball.repository.js';
import { createMatchRepository } from '../../src/repositories/match.repository.js';
import { createMatchSimulator } from '../../src/simulator/matchSimulator.js';
import { buildScoreboard, normalizeDeliveryOutcome } from '../../src/simulator/scoring.js';
import { createTestPrisma, getTestDatabaseUrl, resetTestMatch } from '../helpers/testDb.js';

const describeIfTestDb = getTestDatabaseUrl() ? describe : describe.skip;

describeIfTestDb('Simulator PostgreSQL integration: scoring, persistence & monotonic sequences', () => {
  const prisma = createTestPrisma();
  const ballRepository = createBallRepository(prisma);
  const matchRepository = createMatchRepository(prisma);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('persists wides and no-balls without counting them as legal balls and computes OverResult accurately', async () => {
    const match = await resetTestMatch(prisma, { totalOvers: 2 });

    const script = [
      normalizeDeliveryOutcome({ type: 'run', runs: 1 }), // legal 1
      normalizeDeliveryOutcome({ type: 'wide', extras: 1 }), // ILLEGAL
      normalizeDeliveryOutcome({ type: 'noball', batsmanRuns: 4, extras: 1 }), // ILLEGAL
      normalizeDeliveryOutcome({ type: 'bye', extras: 2 }), // legal 2
      normalizeDeliveryOutcome({ type: 'legbye', extras: 1 }), // legal 3
      normalizeDeliveryOutcome({ type: 'run', runs: 4 }), // legal 4
      normalizeDeliveryOutcome({ type: 'wicket', wicketType: 'bowled' }), // legal 5
      normalizeDeliveryOutcome({ type: 'run', runs: 6 }), // legal 6 -> over 1 complete!
    ];

    try {
      for (const outcome of script) {
        await ballRepository.persistNextDelivery(match.id, { outcome });
      }

      const persistedMatch = await matchRepository.findById(match.id);
      const balls = await ballRepository.findByCycle(match.id, 1);
      const board = buildScoreboard(persistedMatch, balls);
      const overResults = await prisma.overResult.findMany({ where: { matchId: match.id } });

      expect(balls).toHaveLength(8);
      expect(balls.map((b) => b.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      expect(board.legalBalls).toBe(6);
      expect(board.overs).toBe('1.0');
      expect(board.runs).toBe(20);
      expect(board.wickets).toBe(1);
      expect(board.extras).toEqual({ total: 5, wides: 1, noBalls: 1, byes: 2, legByes: 1 });
      expect(overResults).toHaveLength(1);
      expect(overResults[0].totalRuns).toBe(20);
    } finally {
      await prisma.match.deleteMany({ where: { id: match.id } });
    }
  });

  it('never resets sequence numbers across innings transitions, match cycle restarts, or simulator restarts', async () => {
    const match = await resetTestMatch(prisma, { totalOvers: 1 });

    try {
      // Simulator instance #1 plays a complete 1-over innings 1 (6 balls) + innings 2 (6 balls)
      const sim1 = createMatchSimulator({
        matchId: match.id,
        ballRepository,
        matchRepository,
        intervalMs: 1000,
      });

      for (let i = 0; i < 6; i += 1) {
        await sim1.tickOnce({ outcome: normalizeDeliveryOutcome({ type: 'run', runs: 2 }) }); // 12 runs
      }
      for (let i = 0; i < 6; i += 1) {
        await sim1.tickOnce({ outcome: normalizeDeliveryOutcome({ type: 'run', runs: 1 }) }); // 6 runs
      }
      sim1.stop();

      const afterCycle1 = await matchRepository.findById(match.id);
      expect(afterCycle1.currentCycle).toBe(1);
      expect(afterCycle1.lastSeq).toBe(12);

      // Simulate backend restart: brand-new simulator instance #2 reads state from PostgreSQL
      const sim2 = createMatchSimulator({
        matchId: match.id,
        ballRepository,
        matchRepository,
        intervalMs: 1000,
      });

      const firstBallCycle2 = await sim2.tickOnce({
        outcome: normalizeDeliveryOutcome({ type: 'run', runs: 4 }),
      });
      const secondBallCycle2 = await sim2.tickOnce({
        outcome: normalizeDeliveryOutcome({ type: 'dot' }),
      });
      sim2.stop();

      expect(firstBallCycle2.startedNewCycle).toBe(true);
      expect(firstBallCycle2.ball.cycleId).toBe(2);
      expect(firstBallCycle2.ball.innings).toBe(1);
      expect(firstBallCycle2.ball.over).toBe(1);
      expect(firstBallCycle2.ball.seq).toBe(13); // NEVER reset to 1!
      expect(secondBallCycle2.ball.seq).toBe(14);

      const allBalls = await ballRepository.findSinceSeq(match.id, 0, 100);
      expect(allBalls.map((b) => b.seq)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
      ]);
    } finally {
      await prisma.match.deleteMany({ where: { id: match.id } });
    }
  });

  it('allocates strictly unique contiguous sequences under concurrent persistNextDelivery calls', async () => {
    const match = await resetTestMatch(prisma, { totalOvers: 2 });

    try {
      const results = await Promise.all(
        Array.from({ length: 12 }, () =>
          ballRepository.persistNextDelivery(match.id, {
            outcome: normalizeDeliveryOutcome({ type: 'run', runs: 1 }),
          }),
        ),
      );

      const seqs = results.map((r) => r.ball.seq).sort((a, b) => a - b);
      expect(seqs).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
      const updated = await matchRepository.findById(match.id);
      expect(updated.lastSeq).toBe(12);
    } finally {
      await prisma.match.deleteMany({ where: { id: match.id } });
    }
  });
});
