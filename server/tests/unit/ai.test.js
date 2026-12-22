import { describe, expect, it } from 'vitest';
import { createAiRateLimiter } from '../../src/ai/rateLimiter.js';
import { createAiProvider } from '../../src/ai/provider.js';
import { createModerationService, runDeterministicModeration } from '../../src/ai/moderation.js';
import {
  REFUSAL_MESSAGE,
  createAskMatchService,
  validateNumericClaims,
} from '../../src/ai/askMatch.js';

const sampleMatch = {
  id: 'demo',
  name: 'Mumbai Mavericks vs Chennai Challengers',
  format: 'T20',
  teamA: 'Mumbai Mavericks',
  teamB: 'Chennai Challengers',
  totalOvers: 2,
  status: 'LIVE',
  currentCycle: 1,
  currentInnings: 1,
  currentOver: 1,
  lastSeq: 6,
};

const sampleBalls = [
  { seq: 1, cycleId: 1, innings: 1, over: 1, ball: 1, batter: 'A. Sharma', nonStriker: 'R. Verma', bowler: 'D. Chahar', batsmanRuns: 4, extras: 0, totalRuns: 4, extraType: null, isLegal: true, wicket: false, wicketType: null, commentary: 'FOUR!' },
  { seq: 2, cycleId: 1, innings: 1, over: 1, ball: 2, batter: 'A. Sharma', nonStriker: 'R. Verma', bowler: 'D. Chahar', batsmanRuns: 6, extras: 0, totalRuns: 6, extraType: null, isLegal: true, wicket: false, wicketType: null, commentary: 'SIX!' },
  { seq: 3, cycleId: 1, innings: 1, over: 1, ball: 3, batter: 'A. Sharma', nonStriker: 'R. Verma', bowler: 'D. Chahar', batsmanRuns: 1, extras: 0, totalRuns: 1, extraType: null, isLegal: true, wicket: false, wicketType: null, commentary: '1 run.' },
  { seq: 4, cycleId: 1, innings: 1, over: 1, ball: 4, batter: 'R. Verma', nonStriker: 'A. Sharma', bowler: 'D. Chahar', batsmanRuns: 0, extras: 0, totalRuns: 0, extraType: null, isLegal: true, wicket: true, wicketType: 'bowled', dismissedBatter: 'R. Verma', commentary: 'WICKET!' },
  { seq: 5, cycleId: 1, innings: 1, over: 1, ball: 5, batter: 'S. Iyer', nonStriker: 'A. Sharma', bowler: 'D. Chahar', batsmanRuns: 2, extras: 0, totalRuns: 2, extraType: null, isLegal: true, wicket: false, wicketType: null, commentary: '2 runs.' },
  { seq: 6, cycleId: 1, innings: 1, over: 1, ball: 6, batter: 'S. Iyer', nonStriker: 'A. Sharma', bowler: 'D. Chahar', batsmanRuns: 1, extras: 0, totalRuns: 1, extraType: null, isLegal: true, wicket: false, wicketType: null, commentary: '1 run.' },
];

describe('AI rate limiter & provider abstraction', () => {
  it('enforces RPM limit, reserves headroom, and triggers cooldown on 429', () => {
    let fakeNow = 100_000;
    const limiter = createAiRateLimiter({
      maxRpm: 4,
      windowMs: 60_000,
      cooldownMs: 30_000,
      now: () => fakeNow,
    });

    // With reserveSlots=2, only 2 background calls allowed
    expect(limiter.tryAcquire({ reserveSlots: 2 }).allowed).toBe(true);
    expect(limiter.tryAcquire({ reserveSlots: 2 }).allowed).toBe(true);
    expect(limiter.tryAcquire({ reserveSlots: 2 }).allowed).toBe(false);

    // Interactive calls can still use the 2 reserved slots
    expect(limiter.tryAcquire({ reserveSlots: 0 }).allowed).toBe(true);
    expect(limiter.tryAcquire({ reserveSlots: 0 }).allowed).toBe(true);
    expect(limiter.tryAcquire({ reserveSlots: 0 }).allowed).toBe(false);

    // Advance past 60s window
    fakeNow += 61_000;
    expect(limiter.tryAcquire().allowed).toBe(true);

    // Record HTTP 429 cooldown
    limiter.recordRateLimited(15_000);
    expect(limiter.tryAcquire()).toMatchObject({ allowed: false, reason: 'COOLDOWN' });
    fakeNow += 16_000;
    expect(limiter.tryAcquire().allowed).toBe(true);
  });

  it('handles missing key and HTTP 429 without leaking secrets', async () => {
    const unconfigured = createAiProvider({ provider: 'none' });
    expect(unconfigured.isConfigured).toBe(false);
    await expect(unconfigured.generateText({ userPrompt: 'hi' })).rejects.toMatchObject({
      code: 'AI_NOT_CONFIGURED',
    });

    const provider = createAiProvider(
      {
        provider: 'groq',
        groqApiKey: 'super-secret-fake-key',
        maxRpm: 10,
      },
      {
        fetchImpl: async () => ({
          ok: false,
          status: 429,
          headers: { get: () => '20' },
        }),
      },
    );

    await expect(provider.generateText({ userPrompt: 'hi', feature: 'ask' })).rejects.toMatchObject({
      code: 'AI_RATE_LIMITED',
    });
    expect(provider.getRateLimitStats().groq.inCooldown).toBe(true);
  });
});

describe('Chat moderation', () => {
  it('rejects abuse/threats/spam while allowing passionate cricket banter', () => {
    expect(runDeterministicModeration('What a shot!').allowed).toBe(true);
    expect(runDeterministicModeration('Terrible bowling today, we are crushing them!').allowed).toBe(true);
    expect(runDeterministicModeration('Oh no, another dot ball!').allowed).toBe(true);

    expect(runDeterministicModeration('I will kill you after the match').allowed).toBe(false);
    expect(runDeterministicModeration('You are a fucking idiot').allowed).toBe(false);
    expect(runDeterministicModeration('aaaaaaaaaaaaaaaa').allowed).toBe(false);
    expect(runDeterministicModeration('https://a.com https://b.com free crypto').allowed).toBe(false);
  });

  it('falls back safely to deterministic verdict when LLM moderation times out', async () => {
    const moderation = createModerationService({
      aiProvider: {
        isConfigured: true,
        generateText: async () => {
          throw new Error('Request timed out');
        },
      },
    });

    const safe = await moderation.moderate('Great boundary!');
    expect(safe.allowed).toBe(true);
    expect(safe.fallbackUsed).toBe(true);

    const abusive = await moderation.moderate('fuck you loser');
    expect(abusive.allowed).toBe(false);
  });
});

describe('Grounded Ask the Match & hallucination prevention', () => {
  const baseDeps = {
    matchRepository: { findById: async () => sampleMatch },
    ballRepository: { findByCycle: async () => sampleBalls },
  };

  it('answers core match stats deterministically from DB facts', async () => {
    const ask = createAskMatchService({ ...baseDeps, aiProvider: { isConfigured: false } });

    const topScorer = await ask.ask({ matchId: 'demo', question: 'Who is the top scorer?' });
    expect(topScorer.answer).toContain('A. Sharma');
    expect(topScorer.answer).toContain('11 runs');

    const topBowler = await ask.ask({ matchId: 'demo', question: 'Which bowler has taken the most wickets?' });
    expect(topBowler.answer).toContain('D. Chahar');
    expect(topBowler.answer).toContain('1 wicket');

    const score = await ask.ask({ matchId: 'demo', question: 'What is the current score?' });
    expect(score.answer).toContain('14/1');
    expect(score.answer).toContain('1.0 overs');

    const prevOver = await ask.ask({ matchId: 'demo', question: 'How many runs were scored in the previous over?' });
    expect(prevOver.answer).toContain('14 runs');
  });

  it('replies warmly to greetings and handles casual batting/bowling questions with 0 AI calls', async () => {
    let calls = 0;
    const ask = createAskMatchService({
      ...baseDeps,
      aiProvider: { isConfigured: true, generateText: async () => { calls += 1; return 'no'; } },
    });

    const greet = await ask.ask({ matchId: 'demo', question: 'hlo' });
    expect(greet.source).toBe('deterministic');
    expect(greet.intent).toBe('greeting');
    expect(greet.answer).toContain('Match Statistician');

    const batting = await ask.ask({ matchId: 'demo', question: 'who is batting?' });
    expect(batting.answer).toContain('A. Sharma');

    const bowling = await ask.ask({ matchId: 'demo', question: 'who is bowling?' });
    expect(bowling.answer).toContain('M. Pathirana');

    const thanks = await ask.ask({ matchId: 'demo', question: 'thanks' });
    expect(thanks.intent).toBe('greeting');

    const happening = await ask.ask({ matchId: 'demo', question: "what's happening?" });
    expect(happening.intent).toBe('current_score');
    expect(happening.answer).toContain('14/1');

    expect(calls).toBe(0);
  });

  it('routes creative match questions to grounded AI with full batting/bowling cards while refusing off-topic traps', async () => {
    let seenFacts = null;
    const ask = createAskMatchService({
      ...baseDeps,
      aiProvider: {
        isConfigured: true,
        generateText: async ({ userPrompt }) => {
          seenFacts = userPrompt;
          return 'R. Verma was bowled after scoring 0 runs.';
        },
      },
    });

    const creative = await ask.ask({ matchId: 'demo', question: 'who got out?' });
    expect(creative.source).toBe('llm_verified');
    expect(seenFacts).toContain('battingCard');
    expect(seenFacts).toContain('bowlingCard');

    for (const trap of ['Tell me a joke', 'Write Python code', 'Who won the 2011 World Cup?']) {
      const refused = await ask.ask({ matchId: 'demo', question: trap });
      expect(refused.source).toBe('refusal');
      expect(refused.answer).toBe(REFUSAL_MESSAGE);
    }
  });

  it('refuses unsupported, external, and predictive questions', async () => {
    const ask = createAskMatchService({ ...baseDeps, aiProvider: { isConfigured: false } });

    for (const q of [
      'What is the weather forecast tomorrow?',
      'Who will win this match?',
      'How many IPL records does A. Sharma hold?',
      'Is any player injured?',
    ]) {
      const res = await ask.ask({ matchId: 'demo', question: q });
      expect(res.answer).toBe(REFUSAL_MESSAGE);
      expect(res.source).toBe('refusal');
    }
  });

  it('uses ZERO AI calls for common stats questions', async () => {
    let calls = 0;
    const trackingProvider = {
      isConfigured: true,
      generateText: async () => {
        calls += 1;
        return 'Should not be called';
      },
    };
    const ask = createAskMatchService({ ...baseDeps, aiProvider: trackingProvider });

    const score = await ask.ask({ matchId: 'demo', question: 'What is the current score?' });
    const top = await ask.ask({ matchId: 'demo', question: 'Who is the top scorer?' });
    expect(score.source).toBe('deterministic');
    expect(top.source).toBe('deterministic');
    expect(calls).toBe(0);
  });

  it('rejects LLM responses containing invented numbers on open match questions', async () => {
    const hallucinatingProvider = {
      isConfigured: true,
      generateText: async () => 'The team smashed 99 runs in a blistering start!',
    };

    const ask = createAskMatchService({ ...baseDeps, aiProvider: hallucinatingProvider });
    const res = await ask.ask({ matchId: 'demo', question: 'Summarize the match so far' });

    expect(res.hallucinationBlocked).toBe(true);
    expect(res.source).toBe('refusal');
    expect(res.answer).toBe(REFUSAL_MESSAGE);
    expect(res.answer).not.toContain('99');
  });

  it('validates numeric claims strictly', () => {
    const allowed = new Set(['14', '1', '1.0', '11', '3']);
    expect(validateNumericClaims('Team scored 14 for 1 in 1.0 overs.', allowed)).toBe(true);
    expect(validateNumericClaims('Team scored 145 for 2.', allowed)).toBe(false);
  });
});
