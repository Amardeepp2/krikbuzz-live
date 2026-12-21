import { describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  buildScoreboard,
  calculateRunRate,
  formatOvers,
  normalizeDeliveryOutcome,
  planNextDelivery,
} from '../../src/simulator/scoring.js';
import { generateDeliveryOutcome } from '../../src/simulator/generator.js';
import { createMatchSimulator } from '../../src/simulator/matchSimulator.js';
import { createApp } from '../../src/app.js';
import { hashPassword } from '../../src/utils/password.js';
import {
  createInMemoryBallRepository,
  createInMemoryMatchRepository,
  createInMemoryUserRepository,
  createTestConfig,
} from '../helpers/inMemoryRepos.js';

function makeBall(seq, overrides = {}) {
  return {
    id: `b-${seq}`,
    matchId: 'demo',
    seq,
    cycleId: 1,
    innings: 1,
    over: 1,
    ball: seq,
    batter: 'A. Sharma',
    nonStriker: 'R. Verma',
    bowler: 'D. Chahar',
    batsmanRuns: 0,
    extras: 0,
    totalRuns: 0,
    extraType: null,
    isLegal: true,
    wicket: false,
    wicketType: null,
    dismissedBatter: null,
    commentary: 'Dot ball.',
    ...overrides,
  };
}

const baseMatch = {
  id: 'demo',
  name: 'Mumbai Mavericks vs Chennai Challengers',
  format: 'T20',
  teamA: 'Mumbai Mavericks',
  teamB: 'Chennai Challengers',
  totalOvers: 2,
  status: 'LIVE',
  currentCycle: 1,
  currentInnings: 1,
  currentOver: 0,
  lastSeq: 0,
};

describe('Cricket scoring engine', () => {
  it('formats overs strictly from legal balls', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(1)).toBe('0.1');
    expect(formatOvers(30)).toBe('5.0');
    expect(formatOvers(33)).toBe('5.3');
    expect(formatOvers(36)).toBe('6.0');
  });

  it('calculates run rate and handles zero legal balls safely', () => {
    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(2, 0)).toBe(0); // e.g., only wides bowled so far
    expect(calculateRunRate(30, 30)).toBe(6);
    expect(calculateRunRate(45, 30)).toBe(9);
    expect(calculateRunRate(25, 18)).toBe(8.33);
  });

  it('normalizes dot, runs, wide, noball, bye, legbye, and wicket correctly', () => {
    expect(normalizeDeliveryOutcome({ type: 'dot' })).toMatchObject({
      batsmanRuns: 0, extras: 0, totalRuns: 0, isLegal: true, wicket: false,
    });
    expect(normalizeDeliveryOutcome({ type: 'run', runs: 1 })).toMatchObject({
      batsmanRuns: 1, extras: 0, totalRuns: 1, isLegal: true, wicket: false,
    });
    expect(normalizeDeliveryOutcome({ type: 'run', runs: 4 })).toMatchObject({
      batsmanRuns: 4, extras: 0, totalRuns: 4, isLegal: true, wicket: false,
    });
    expect(normalizeDeliveryOutcome({ type: 'run', runs: 6 })).toMatchObject({
      batsmanRuns: 6, extras: 0, totalRuns: 6, isLegal: true, wicket: false,
    });
    expect(normalizeDeliveryOutcome({ type: 'wide', extras: 1 })).toMatchObject({
      batsmanRuns: 0, extras: 1, totalRuns: 1, extraType: 'wide', isLegal: false, wicket: false,
    });
    expect(normalizeDeliveryOutcome({ type: 'noball', batsmanRuns: 4, extras: 1 })).toMatchObject({
      batsmanRuns: 4, extras: 1, totalRuns: 5, extraType: 'noball', isLegal: false, wicket: false,
    });
    expect(normalizeDeliveryOutcome({ type: 'bye', extras: 2 })).toMatchObject({
      batsmanRuns: 0, extras: 2, totalRuns: 2, extraType: 'bye', isLegal: true, wicket: false,
    });
    expect(normalizeDeliveryOutcome({ type: 'legbye', extras: 1 })).toMatchObject({
      batsmanRuns: 0, extras: 1, totalRuns: 1, extraType: 'legbye', isLegal: true, wicket: false,
    });
    expect(normalizeDeliveryOutcome({ type: 'wicket', wicketType: 'bowled' })).toMatchObject({
      batsmanRuns: 0, extras: 0, totalRuns: 0, isLegal: true, wicket: true, wicketType: 'bowled',
    });
  });

  it('does NOT count wides and no-balls as legal balls, while byes and leg-byes DO count', () => {
    const balls = [
      makeBall(1, { ball: 1, batsmanRuns: 1, totalRuns: 1 }),
      makeBall(2, { ball: 1, extraType: 'wide', extras: 1, totalRuns: 1, isLegal: false }),
      makeBall(3, { ball: 1, extraType: 'noball', batsmanRuns: 4, extras: 1, totalRuns: 5, isLegal: false }),
      makeBall(4, { ball: 2, extraType: 'bye', extras: 2, totalRuns: 2, isLegal: true }),
      makeBall(5, { ball: 3, extraType: 'legbye', extras: 1, totalRuns: 1, isLegal: true }),
      makeBall(6, { ball: 4, batsmanRuns: 6, totalRuns: 6, isLegal: true }),
      makeBall(7, { ball: 5, wicket: true, wicketType: 'bowled', isLegal: true }),
      makeBall(8, { ball: 6, batsmanRuns: 0, totalRuns: 0, isLegal: true }),
    ];

    const board = buildScoreboard({ ...baseMatch, lastSeq: 8 }, balls);

    // 8 total deliveries, 2 illegal (wide + noball) => 6 legal balls = 1.0 over!
    expect(board.legalBalls).toBe(6);
    expect(board.overs).toBe('1.0');
    expect(board.runs).toBe(16);
    expect(board.wickets).toBe(1);
    expect(board.extras).toEqual({ total: 5, wides: 1, noBalls: 1, byes: 2, legByes: 1 });
    expect(board.runRate).toBe(16);

    // Bowler charged for bat runs + wide + noball (NOT byes/leg-byes = 3)
    const bowler = board.bowlingCard[0];
    expect(bowler.legalBalls).toBe(6);
    expect(bowler.overs).toBe('1.0');
    expect(bowler.runs).toBe(13);
    expect(bowler.wides).toBe(1);
    expect(bowler.noBalls).toBe(1);
    expect(bowler.wickets).toBe(1);
  });

  it('transitions from innings 1 to innings 2 and restarts cycle when innings 2 completes', () => {
    const oneOverMatch = { ...baseMatch, totalOvers: 1, currentCycle: 1 };
    // 6 legal balls in innings 1 = 12 runs
    const inn1Balls = Array.from({ length: 6 }, (_, i) =>
      makeBall(i + 1, { innings: 1, over: 1, ball: i + 1, batsmanRuns: 2, totalRuns: 2 }),
    );
    const planInn2 = planNextDelivery({ ...oneOverMatch, lastSeq: 6 }, inn1Balls);
    expect(planInn2.cycleId).toBe(1);
    expect(planInn2.innings).toBe(2);
    expect(planInn2.over).toBe(1);
    expect(planInn2.target).toBe(13);
    expect(planInn2.priorRunsInInnings).toBe(0);

    // 6 legal balls in innings 2 = 6 runs (target not reached, overs exhausted)
    const inn2Balls = Array.from({ length: 6 }, (_, i) =>
      makeBall(i + 7, {
        innings: 2,
        over: 1,
        ball: i + 1,
        batter: 'R. Gaikwad',
        nonStriker: 'D. Conway',
        bowler: 'V. Chahar',
        batsmanRuns: 1,
        totalRuns: 1,
      }),
    );
    const nextCyclePlan = planNextDelivery(
      { ...oneOverMatch, currentInnings: 2, currentOver: 1, lastSeq: 12 },
      [...inn1Balls, ...inn2Balls],
    );
    expect(nextCyclePlan.startedNewCycle).toBe(true);
    expect(nextCyclePlan.cycleId).toBe(2);
    expect(nextCyclePlan.innings).toBe(1);
    expect(nextCyclePlan.over).toBe(1);
    expect(nextCyclePlan.priorRunsInInnings).toBe(0);
    expect(nextCyclePlan.legalBallsInInningsSoFar).toBe(0);
  });

  it('produces a believable weighted delivery distribution (not all boundaries)', () => {
    let seed = 42;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    const counts = { dot: 0, run1to3: 0, boundary: 0, extra: 0, wicket: 0 };
    for (let i = 0; i < 1000; i += 1) {
      const outcome = generateDeliveryOutcome(rng);
      if (outcome.wicket) counts.wicket += 1;
      else if (outcome.extraType) counts.extra += 1;
      else if (outcome.batsmanRuns === 4 || outcome.batsmanRuns === 6) counts.boundary += 1;
      else if (outcome.batsmanRuns === 0) counts.dot += 1;
      else counts.run1to3 += 1;
    }

    expect(counts.dot).toBeGreaterThan(200);
    expect(counts.run1to3).toBeGreaterThan(250);
    expect(counts.boundary).toBeGreaterThan(80);
    expect(counts.boundary).toBeLessThan(250);
    expect(counts.extra).toBeGreaterThan(40);
    expect(counts.wicket).toBeGreaterThan(15);
  });
});

describe('Admin simulator control and loop safety', () => {
  it('blocks unauthenticated and FAN users from POST /api/matches/:id/simulate and allows ADMIN', async () => {
    const config = createTestConfig();
    const userRepository = createInMemoryUserRepository();
    const matchRepository = createInMemoryMatchRepository([{ ...baseMatch }]);
    const ballRepository = createInMemoryBallRepository();

    const fanHash = await hashPassword('fan-pass-123', 10);
    const adminHash = await hashPassword('admin-pass-123', 10);

    await userRepository.create({
      name: 'Fan User',
      email: 'fan@test.com',
      passwordHash: fanHash,
      role: 'FAN',
    });
    await userRepository.create({
      name: 'Admin User',
      email: 'admin@test.com',
      passwordHash: adminHash,
      role: 'ADMIN',
    });

    const simulator = {
      start: async () => ({ matchId: 'demo', running: true }),
      pause: async () => ({ matchId: 'demo', running: false }),
      resume: async () => ({ matchId: 'demo', running: true }),
    };

    const app = createApp({
      config,
      userRepository,
      matchRepository,
      ballRepository,
      simulatorRegistry: new Map([['demo', simulator]]),
    });

    const fanLogin = await request(app).post('/api/auth/login').send({
      email: 'fan@test.com',
      password: 'fan-pass-123',
    });
    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@test.com',
      password: 'admin-pass-123',
    });

    const noAuth = await request(app).post('/api/matches/demo/simulate').send({ action: 'pause' });
    expect(noAuth.status).toBe(401);

    const fanAttempt = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanLogin.body.token}`)
      .send({ action: 'pause' });
    expect(fanAttempt.status).toBe(403);

    const badAction = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminLogin.body.token}`)
      .send({ action: 'destroy' });
    expect(badAction.status).toBe(400);

    const adminPause = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminLogin.body.token}`)
      .send({ action: 'pause' });
    expect(adminPause.status).toBe(200);
    expect(adminPause.body.simulator.running).toBe(false);
  });

  it('prevents duplicate simulator loops when start() is called repeatedly', async () => {
    let persistCalls = 0;
    const sim = createMatchSimulator({
      matchId: 'demo',
      intervalMs: 100,
      matchRepository: {
        findById: async () => ({ ...baseMatch }),
        updateStatus: async () => ({ ...baseMatch }),
      },
      ballRepository: {
        persistNextDelivery: async () => {
          persistCalls += 1;
          return { ball: makeBall(persistCalls), match: { ...baseMatch, lastSeq: persistCalls } };
        },
      },
    });

    await sim.start();
    await sim.start();
    await sim.start();
    await new Promise((r) => setTimeout(r, 260));
    sim.stop();

    // At 100ms interval over 260ms, a single loop runs 2 ticks (duplicate loops would run 6+)
    expect(persistCalls).toBeGreaterThanOrEqual(1);
    expect(persistCalls).toBeLessThanOrEqual(3);
  });
});
