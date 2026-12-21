import { logger } from '../config/logger.js';
import { generateDeterministicCommentary } from '../simulator/generator.js';

/**
 * Free-tier-aware asynchronous commentary worker.
 *
 * Strategy:
 * - Never delays ball persistence or WebSocket ball broadcast.
 * - Immediately persists a deterministic `FALLBACK` line per ball (`AICommentary.ballId` unique).
 * - Batches `batchSize` (default 10) balls per AI call ONLY while clients are connected.
 * - Max 60 commentary AI calls/day (enforced persistently via `AiDailyUsage`).
 * - Automatic Groq -> Gemini failover; keeps fallback text cleanly on any error/quota limit.
 */
export function createCommentaryWorker({
  prisma,
  aiProvider = null,
  wsHub = null,
  batchSize = 10,
  reserveRpmSlots = 0,
}) {
  const seenBalls = new Set();
  const pendingBatches = new Map(); // matchId -> Array<Ball>
  const flushingMatches = new Set();

  function publishCommentary(ball, saved) {
    if (!wsHub) return;
    wsHub.publishEvent(ball.matchId, {
      type: 'commentary',
      matchId: ball.matchId,
      ballId: ball.id,
      seq: ball.seq,
      text: saved.text,
      status: String(saved.status).toLowerCase(),
    });
  }

  async function ensureFallbackSaved(ball) {
    const existing = await prisma.aICommentary.findUnique({
      where: { ballId: ball.id },
    });
    if (existing) {
      return existing;
    }

    const fallbackText = ball.commentary || generateDeterministicCommentary(ball);
    try {
      const saved = await prisma.aICommentary.create({
        data: {
          ballId: ball.id,
          text: fallbackText,
          status: 'FALLBACK',
        },
      });
      publishCommentary(ball, saved);
      return saved;
    } catch (err) {
      if (err?.code === 'P2002') {
        return prisma.aICommentary.findUnique({ where: { ballId: ball.id } });
      }
      throw err;
    }
  }

  async function flushBatch(matchId) {
    if (flushingMatches.has(matchId)) return null;
    const queue = pendingBatches.get(matchId);
    if (!queue || queue.length < batchSize) return null;

    // Double-check clients are still connected before spending daily quota!
    const connected = wsHub ? wsHub.getConnectionCount(matchId) : 0;
    if (connected <= 0) {
      pendingBatches.delete(matchId);
      return { skipped: true, reason: 'NO_CLIENTS' };
    }

    const batch = queue.splice(0, batchSize);
    if (queue.length === 0) {
      pendingBatches.delete(matchId);
    }

    if (!aiProvider?.isConfigured) {
      return { skipped: true, reason: 'NOT_CONFIGURED', count: batch.length };
    }

    flushingMatches.add(matchId);
    try {
      // Supply strictly per-ball data only (no unrelated historical statistics!).
      const payload = batch.map((b) => ({
        seq: b.seq,
        runs: b.batsmanRuns,
        batsmanRuns: b.batsmanRuns,
        extras: b.extras,
        extraType: b.extraType,
        totalRuns: b.totalRuns,
        isLegal: b.isLegal,
        wicket: b.wicket,
        wicketType: b.wicketType,
      }));

      const raw = await aiProvider.generateText({
        feature: 'commentary',
        systemPrompt:
          'You write crisp cricket commentary. Given a JSON array of independent deliveries, ' +
          'return ONLY a JSON array of objects [{"seq":<number>,"text":"<max 16 words>"}]. ' +
          'Use ONLY the fields in each delivery object. Never invent dropped catches, pressure, or history across balls.',
        userPrompt: JSON.stringify(payload),
        temperature: 0.4,
        maxTokens: 700,
        reserveSlots: reserveRpmSlots,
      });

      const match = raw.match(/\[[\s\S]*\]/);
      if (!match) {
        return { fallback: true, reason: 'INVALID_JSON', count: batch.length };
      }

      const parsed = JSON.parse(match[0]);
      if (!Array.isArray(parsed)) {
        return { fallback: true, reason: 'INVALID_ARRAY', count: batch.length };
      }

      const bySeq = new Map(batch.map((b) => [b.seq, b]));
      let updatedCount = 0;

      for (const item of parsed) {
        const ball = bySeq.get(Number(item?.seq));
        const cleanText = typeof item?.text === 'string' ? item.text.trim() : '';
        if (!ball || !cleanText) continue;

        const saved = await prisma.aICommentary.upsert({
          where: { ballId: ball.id },
          update: {
            text: cleanText,
            status: 'GENERATED',
          },
          create: {
            ballId: ball.id,
            text: cleanText,
            status: 'GENERATED',
          },
        });
        publishCommentary(ball, saved);
        updatedCount += 1;
      }

      return { generated: true, updatedCount, batchSize: batch.length };
    } catch (err) {
      logger.debug('Batched AI commentary failed; keeping fallback lines', {
        matchId,
        batchSize: batch.length,
        reason: err?.code || err?.message,
      });
      return { fallback: true, reason: err?.code || 'ERROR', count: batch.length };
    } finally {
      flushingMatches.delete(matchId);
    }
  }

  async function processBall(ball) {
    if (!ball?.id || seenBalls.has(ball.id)) {
      return null;
    }
    seenBalls.add(ball.id);
    if (seenBalls.size > 2000) {
      const oldest = seenBalls.values().next().value;
      seenBalls.delete(oldest);
    }

    try {
      const fallbackRow = await ensureFallbackSaved(ball);

      // Skip AI batching completely if no clients are watching or AI is unconfigured.
      const connected = wsHub ? wsHub.getConnectionCount(ball.matchId) : 0;
      if (connected <= 0) {
        pendingBatches.delete(ball.matchId);
        return fallbackRow;
      }

      if (!aiProvider?.isConfigured) {
        return fallbackRow;
      }

      if (!pendingBatches.has(ball.matchId)) {
        pendingBatches.set(ball.matchId, []);
      }
      const queue = pendingBatches.get(ball.matchId);
      queue.push(ball);

      if (queue.length >= batchSize) {
        await flushBatch(ball.matchId);
      }

      return fallbackRow;
    } catch (err) {
      logger.warn('Commentary worker failed safely', {
        ballId: ball.id,
        seq: ball.seq,
        message: err?.message,
      });
      return null;
    }
  }

  return {
    enqueue(ball) {
      void processBall(ball);
    },
    generateForBall: processBall,
    flushBatch,
    getPendingCount: (matchId) => pendingBatches.get(matchId)?.length || 0,
  };
}
