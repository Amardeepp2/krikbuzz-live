import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createAiProvider } from '../../src/ai/provider.js';
import { createModerationService } from '../../src/ai/moderation.js';
import { createMatchStateCache } from '../../src/services/matchCache.js';
import { createApp } from '../../src/app.js';
import { createTestConfig } from '../helpers/inMemoryRepos.js';

describe('Free-tier resilience: failover, cache, moderation quota & stall detection', () => {
  it('fails over from Groq 429/timeout to Gemini automatically (mocked fetch)', async () => {
    const calls = [];
    const mockFetch = async (url) => {
      calls.push(url);
      if (url.includes('api.groq.com')) {
        return { ok: false, status: 429, headers: { get: () => '10' } };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: 'Gemini backup response' }] } }],
        }),
      };
    };

    const ai = createAiProvider(
      {
        provider: 'groq',
        groqApiKey: 'fake-groq-key',
        geminiApiKey: 'fake-gemini-key',
        maxRpm: 20,
      },
      { fetchImpl: mockFetch },
    );

    const text = await ai.generateText({ userPrompt: 'Summarize', feature: 'ask' });
    expect(text).toBe('Gemini backup response');
    expect(calls[0]).toContain('api.groq.com');
    expect(calls[1]).toContain('generativelanguage.googleapis.com');
  });

  it('skips AI moderation for messages rejected by local checks', async () => {
    let aiCalls = 0;
    const mod = createModerationService({
      aiProvider: {
        isConfigured: true,
        generateText: async () => {
          aiCalls += 1;
          return '{"allow":true}';
        },
      },
    });

    const bad = await mod.moderate('I will kill you right now');
    expect(bad.allowed).toBe(false);
    expect(bad.source).toBe('deterministic');
    expect(aiCalls).toBe(0);

    const ok = await mod.moderate('Great bowling spell!');
    expect(ok.allowed).toBe(true);
    expect(aiCalls).toBe(1);
  });

  it('caches match state in memory and updates post-commit without re-reading DB', async () => {
    let findByIdCalls = 0;
    let findByCycleCalls = 0;
    const match = {
      id: 'demo',
      name: 'Demo',
      format: 'T20',
      teamA: 'A',
      teamB: 'B',
      totalOvers: 2,
      status: 'LIVE',
      currentCycle: 1,
      currentInnings: 1,
      currentOver: 1,
      lastSeq: 1,
    };
    const b1 = {
      id: 'b1', matchId: 'demo', seq: 1, cycleId: 1, innings: 1, over: 1, ball: 1,
      batter: 'A. Sharma', nonStriker: 'R. Verma', bowler: 'D. Chahar',
      batsmanRuns: 4, extras: 0, totalRuns: 4, extraType: null, isLegal: true, wicket: false,
    };
    const b2 = {
      ...b1, id: 'b2', seq: 2, ball: 2, batsmanRuns: 6, totalRuns: 6,
    };

    const cache = createMatchStateCache({
      matchRepository: {
        findById: async () => { findByIdCalls += 1; return match; },
      },
      ballRepository: {
        findByCycle: async () => { findByCycleCalls += 1; return [b1]; },
        countByMatch: async () => 1,
      },
    });

    const s1 = await cache.getMatchState('demo');
    const s2 = await cache.getMatchState('demo');
    expect(s1.scoreboard.runs).toBe(4);
    expect(s2.scoreboard.runs).toBe(4);
    expect(findByIdCalls).toBe(1);
    expect(findByCycleCalls).toBe(1);

    cache.applyCommittedBall({ ball: b2, match: { ...match, lastSeq: 2 } });
    const s3 = await cache.getMatchState('demo');
    expect(s3.scoreboard.runs).toBe(10);
    expect(s3.totalBalls).toBe(2);
    expect(findByIdCalls).toBe(1); // Still zero extra DB reads!
  });

  it('returns 503 on /api/health when LIVE simulator is stalled, and 200 when PAUSED', async () => {
    const staleApp = createApp({
      config: createTestConfig({ simulator: { intervalMs: 2500, stallThresholdMs: 30_000, autoStart: false } }),
      checkDatabase: async () => ({ connected: true }),
      getSimulatorHealth: async () => ({
        matchId: 'demo',
        status: 'live',
        running: true,
        lastSeq: 42,
        lastBallAt: '2026-12-21T10:00:00.000Z',
        lastProgressAtMs: Date.now() - 60_000,
      }),
    });

    const stalledRes = await request(staleApp).get('/api/health');
    expect(stalledRes.status).toBe(503);
    expect(stalledRes.body.status).toBe('stalled');
    expect(stalledRes.body.simulator.stalled).toBe(true);

    const pausedApp = createApp({
      config: createTestConfig(),
      checkDatabase: async () => ({ connected: true }),
      getSimulatorHealth: async () => ({
        matchId: 'demo',
        status: 'paused',
        running: false,
        lastSeq: 42,
        lastBallAt: '2026-12-21T10:00:00.000Z',
        lastProgressAtMs: Date.now() - 120_000,
      }),
    });

    const pausedRes = await request(pausedApp).get('/api/health');
    expect(pausedRes.status).toBe(200);
    expect(pausedRes.body.status).toBe('ok');
    expect(pausedRes.body.simulator.stalled).toBe(false);
  });
});
