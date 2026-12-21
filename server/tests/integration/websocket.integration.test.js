import http from 'node:http';
import { afterAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createBallRepository } from '../../src/repositories/ball.repository.js';
import { normalizeDeliveryOutcome } from '../../src/simulator/scoring.js';
import { createWebSocketHub } from '../../src/websocket/wsHub.js';
import { createTestPrisma, getTestDatabaseUrl, resetTestMatch } from '../helpers/testDb.js';

const describeIfTestDb = getTestDatabaseUrl() ? describe : describe.skip;

function percentile(sortedValues, p) {
  if (sortedValues.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sortedValues.length) - 1;
  return sortedValues[Math.max(0, Math.min(sortedValues.length - 1, idx))];
}

function startTestWsServer({ ballRepository, beforeReplayQuery = null }) {
  const server = http.createServer();
  const hub = createWebSocketHub({
    server,
    ballRepository,
    path: '/ws',
    heartbeatIntervalMs: 60_000,
    beforeReplayQuery,
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const baseUrl = `ws://127.0.0.1:${addr.port}/ws`;
      resolve({
        hub,
        baseUrl,
        async close() {
          await hub.close();
          await new Promise((res) => server.close(res));
        },
      });
    });
  });
}

function connectClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];
    const receivedAt = [];

    ws.on('message', (raw) => {
      const now = Date.now();
      const parsed = JSON.parse(raw.toString());
      messages.push(parsed);
      receivedAt.push(now);
    });

    ws.once('open', () => resolve({ ws, messages, receivedAt }));
    ws.once('error', reject);
  });
}

async function waitFor(predicate, timeoutMs = 5000, intervalMs = 15) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for condition`);
}

function closeClient(ws) {
  return new Promise((resolve) => {
    if (ws.readyState === WebSocket.CLOSED) return resolve();
    ws.once('close', resolve);
    ws.close();
  });
}

describeIfTestDb('Stage 3 WebSocket real-time hub, race-free replay & 50-client latency', () => {
  const prisma = createTestPrisma();
  const ballRepository = createBallRepository(prisma);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('replays missed balls strictly after since= in ascending order and continues live', async () => {
    const match = await resetTestMatch(prisma, { totalOvers: 5 });
    const srv = await startTestWsServer({ ballRepository });

    try {
      // Persist 5 balls before client connects
      for (let i = 0; i < 5; i += 1) {
        await ballRepository.persistNextDelivery(match.id, {
          outcome: normalizeDeliveryOutcome({ type: 'run', runs: 1 }),
        });
      }

      // Reconnect with since=2 -> expects 3, 4, 5 replayed, then live 6, 7
      const client = await connectClient(`${srv.baseUrl}?matchId=${match.id}&since=2`);
      await waitFor(() =>
        client.messages.some((m) => m.type === 'sync_complete'),
      );

      const b6 = await ballRepository.persistNextDelivery(match.id, {
        outcome: normalizeDeliveryOutcome({ type: 'run', runs: 4 }),
      });
      srv.hub.publishBall(b6.ball);

      const b7 = await ballRepository.persistNextDelivery(match.id, {
        outcome: normalizeDeliveryOutcome({ type: 'run', runs: 6 }),
      });
      srv.hub.publishBall(b7.ball);

      await waitFor(() => client.messages.filter((m) => m.type === 'ball').length === 5);

      const ballMsgs = client.messages.filter((m) => m.type === 'ball');
      expect(ballMsgs.map((b) => b.seq)).toEqual([3, 4, 5, 6, 7]);
      expect(ballMsgs[3]).toMatchObject({ type: 'ball', seq: 6, runs: 4, totalRuns: 4, isLegal: true });
      await closeClient(client.ws);
    } finally {
      await srv.close();
      await prisma.match.deleteMany({ where: { id: match.id } });
    }
  });

  it('prevents replay-to-live race when new balls arrive during catch-up (zero gaps, zero duplicates)', async () => {
    const match = await resetTestMatch(prisma, { totalOvers: 5 });

    let releaseReplay;
    let replayEntered;
    const replayEnteredPromise = new Promise((res) => {
      replayEntered = res;
    });
    const replayGate = new Promise((res) => {
      releaseReplay = res;
    });

    const srv = await startTestWsServer({
      ballRepository,
      beforeReplayQuery: async () => {
        replayEntered();
        await replayGate;
      },
    });

    try {
      // Historical balls 1..5 committed BEFORE reconnect
      for (let i = 0; i < 5; i += 1) {
        await ballRepository.persistNextDelivery(match.id, {
          outcome: normalizeDeliveryOutcome({ type: 'run', runs: 1 }),
        });
      }

      // Client reconnects asking for since=2 while replay DB query is paused at gate
      const client = await connectClient(`${srv.baseUrl}?matchId=${match.id}&since=2`);
      await replayEnteredPromise;

      // WHILE replay query is blocked, persist AND publish live balls 6, 7, 8!
      // These are ALSO in PostgreSQL when replay finally runs AND buffered in memory!
      for (const runs of [2, 4, 6]) {
        const saved = await ballRepository.persistNextDelivery(match.id, {
          outcome: normalizeDeliveryOutcome({ type: 'run', runs }),
        });
        srv.hub.publishBall(saved.ball);
      }

      // Release historical replay query (which will now see 3,4,5,6,7,8!)
      releaseReplay();

      await waitFor(() => client.messages.some((m) => m.type === 'sync_complete'));

      // Also publish live balls 9 & 10 after catch-up completes
      for (const runs of [1, 0]) {
        const saved = await ballRepository.persistNextDelivery(match.id, {
          outcome: normalizeDeliveryOutcome(runs === 0 ? { type: 'dot' } : { type: 'run', runs }),
        });
        srv.hub.publishBall(saved.ball);
      }

      await waitFor(() => client.messages.filter((m) => m.type === 'ball').length === 8);
      // Wait briefly to confirm no stray duplicates arrive
      await new Promise((r) => setTimeout(r, 100));

      const ballMsgs = client.messages.filter((m) => m.type === 'ball');
      const seqs = ballMsgs.map((b) => b.seq);
      expect(seqs).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
      expect(new Set(seqs).size).toBe(8);
      await closeClient(client.ws);
    } finally {
      await srv.close();
      await prisma.match.deleteMany({ where: { id: match.id } });
    }
  });

  it('isolates subscriptions across different matches and rejects malformed URLs', async () => {
    const matchA = await resetTestMatch(prisma, { id: `ws-a-${Date.now()}`, totalOvers: 2 });
    const matchB = await resetTestMatch(prisma, { id: `ws-b-${Date.now()}`, totalOvers: 2 });
    const srv = await startTestWsServer({ ballRepository });

    try {
      const clientA = await connectClient(`${srv.baseUrl}?matchId=${matchA.id}`);
      const clientB = await connectClient(`${srv.baseUrl}?matchId=${matchB.id}`);

      const ballA = await ballRepository.persistNextDelivery(matchA.id, {
        outcome: normalizeDeliveryOutcome({ type: 'run', runs: 4 }),
      });
      srv.hub.publishBall(ballA.ball);

      await waitFor(() => clientA.messages.length === 1);
      await new Promise((r) => setTimeout(r, 80));

      expect(clientA.messages[0].matchId).toBe(matchA.id);
      expect(clientB.messages).toHaveLength(0);

      // Invalid since parameter should close with 1008
      const closeCode = await new Promise((resolve) => {
        const badWs = new WebSocket(`${srv.baseUrl}?matchId=${matchA.id}&since=-1`);
        badWs.once('close', (code) => resolve(code));
      });
      expect(closeCode).toBe(1008);

      await Promise.all([closeClient(clientA.ws), closeClient(clientB.ws)]);
    } finally {
      await srv.close();
      await prisma.match.deleteMany({ where: { id: { in: [matchA.id, matchB.id] } } });
    }
  });

  it('delivers committed balls to 50 simultaneous clients under 1s (reports p50, p95, p99)', async () => {
    const CLIENT_COUNT = 50;
    const BALL_COUNT = 5;
    const match = await resetTestMatch(prisma, { totalOvers: 5 });
    const srv = await startTestWsServer({ ballRepository });

    try {
      const clients = await Promise.all(
        Array.from({ length: CLIENT_COUNT }, () =>
          connectClient(`${srv.baseUrl}?matchId=${match.id}`),
        ),
      );

      expect(srv.hub.getConnectionCount(match.id)).toBe(CLIENT_COUNT);

      const publishedAtBySeq = new Map();
      for (let i = 0; i < BALL_COUNT; i += 1) {
        const saved = await ballRepository.persistNextDelivery(match.id, {
          outcome: normalizeDeliveryOutcome({ type: 'run', runs: (i % 4) + 1 }),
        });
        const publishedAt = Date.now();
        publishedAtBySeq.set(saved.ball.seq, publishedAt);
        srv.hub.publishBall(saved.ball, publishedAt);
        await new Promise((r) => setTimeout(r, 25));
      }

      await waitFor(
        () => clients.every((c) => c.messages.filter((m) => m.type === 'ball').length === BALL_COUNT),
        5000,
      );

      const latencies = [];
      for (const client of clients) {
        const seqs = [];
        for (let i = 0; i < client.messages.length; i += 1) {
          const msg = client.messages[i];
          if (msg.type !== 'ball') continue;
          seqs.push(msg.seq);
          const pub = publishedAtBySeq.get(msg.seq);
          latencies.push(Math.max(0, client.receivedAt[i] - pub));
        }
        expect(seqs).toEqual([1, 2, 3, 4, 5]);
      }

      latencies.sort((a, b) => a - b);
      const p50 = percentile(latencies, 50);
      const p95 = percentile(latencies, 95);
      const p99 = percentile(latencies, 99);
      const max = latencies[latencies.length - 1];

      console.log(
        `[WS Load Test] clients=${CLIENT_COUNT}, balls=${BALL_COUNT}, samples=${latencies.length}, p50=${p50}ms, p95=${p95}ms, p99=${p99}ms, max=${max}ms`,
      );

      expect(latencies).toHaveLength(CLIENT_COUNT * BALL_COUNT);
      expect(p99).toBeLessThan(1000);

      await Promise.all(clients.map((c) => closeClient(c.ws)));
      await waitFor(() => srv.hub.getConnectionCount(match.id) === 0, 2000);
    } finally {
      await srv.close();
      await prisma.match.deleteMany({ where: { id: match.id } });
    }
  });
});
