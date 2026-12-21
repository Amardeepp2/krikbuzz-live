import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import {
  createInMemoryBallRepository,
  createInMemoryMatchRepository,
  createTestConfig,
} from '../helpers/inMemoryRepos.js';

const demoMatch = {
  id: 'demo',
  name: 'Mumbai Mavericks vs Chennai Challengers',
  format: 'T20',
  teamA: 'Mumbai Mavericks',
  teamB: 'Chennai Challengers',
  totalOvers: 20,
  status: 'LIVE',
  currentCycle: 1,
  currentInnings: 1,
  currentOver: 2,
  lastSeq: 3,
  createdAt: new Date('2026-12-21T10:00:00.000Z'),
  updatedAt: new Date('2026-12-21T10:05:00.000Z'),
};

const sampleBalls = [
  {
    id: 'b1',
    matchId: 'demo',
    seq: 1,
    cycleId: 1,
    innings: 1,
    over: 1,
    ball: 1,
    batter: 'A. Sharma',
    nonStriker: 'R. Verma',
    bowler: 'M. Kumar',
    batsmanRuns: 4,
    extras: 0,
    totalRuns: 4,
    extraType: null,
    isLegal: true,
    wicket: false,
    wicketType: null,
    dismissedBatter: null,
    commentary: 'FOUR!',
    createdAt: new Date('2026-12-21T10:01:00.000Z'),
  },
  {
    id: 'b2',
    matchId: 'demo',
    seq: 2,
    cycleId: 1,
    innings: 1,
    over: 1,
    ball: 2,
    batter: 'A. Sharma',
    nonStriker: 'R. Verma',
    bowler: 'M. Kumar',
    batsmanRuns: 0,
    extras: 1,
    totalRuns: 1,
    extraType: 'wide',
    isLegal: false,
    wicket: false,
    wicketType: null,
    dismissedBatter: null,
    commentary: 'Wide ball.',
    createdAt: new Date('2026-12-21T10:01:03.000Z'),
  },
  {
    id: 'b3',
    matchId: 'demo',
    seq: 3,
    cycleId: 1,
    innings: 1,
    over: 1,
    ball: 2,
    batter: 'A. Sharma',
    nonStriker: 'R. Verma',
    bowler: 'M. Kumar',
    batsmanRuns: 6,
    extras: 0,
    totalRuns: 6,
    extraType: null,
    isLegal: true,
    wicket: false,
    wicketType: null,
    dismissedBatter: null,
    commentary: 'SIX!',
    createdAt: new Date('2026-12-21T10:01:06.000Z'),
  },
];

function buildMatchApp() {
  return createApp({
    config: createTestConfig(),
    matchRepository: createInMemoryMatchRepository([demoMatch]),
    ballRepository: createInMemoryBallRepository(sampleBalls),
    checkDatabase: async () => ({ connected: true }),
  });
}

describe('Match API', () => {
  it('lists available matches', async () => {
    const app = buildMatchApp();
    const res = await request(app).get('/api/matches');

    expect(res.status).toBe(200);
    expect(res.body.matches).toHaveLength(1);
    expect(res.body.matches[0].id).toBe('demo');
    expect(res.body.matches[0].status).toBe('live');
  });

  it('returns match details with totalBalls and latestBall', async () => {
    const app = buildMatchApp();
    const res = await request(app).get('/api/matches/demo');

    expect(res.status).toBe(200);
    expect(res.body.match.id).toBe('demo');
    expect(res.body.match.totalBalls).toBe(3);
    expect(res.body.match.latestBall.seq).toBe(3);
  });

  it('returns 404 for unknown match ID', async () => {
    const app = buildMatchApp();
    const res = await request(app).get('/api/matches/nonexistent');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('replays balls strictly after since cursor in ascending sequence order', async () => {
    const app = buildMatchApp();
    const res = await request(app).get('/api/matches/demo/balls?since=1&limit=10');

    expect(res.status).toBe(200);
    expect(res.body.matchId).toBe('demo');
    expect(res.body.since).toBe(1);
    expect(res.body.count).toBe(2);
    expect(res.body.lastSeq).toBe(3);
    expect(res.body.balls.map((b) => b.seq)).toEqual([2, 3]);
  });

  it('rejects negative since parameter or oversized limit', async () => {
    const app = buildMatchApp();
    const neg = await request(app).get('/api/matches/demo/balls?since=-5');
    const big = await request(app).get('/api/matches/demo/balls?limit=5000');

    expect(neg.status).toBe(400);
    expect(big.status).toBe(400);
  });
});
