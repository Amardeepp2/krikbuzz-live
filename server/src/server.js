import http from 'node:http';
import { createApp } from './app.js';
import { getConfig } from './config/env.js';
import { logger } from './config/logger.js';
import { disconnectPrisma, getPrismaClient } from './config/prisma.js';
import { createBallRepository } from './repositories/ball.repository.js';
import { createMatchRepository } from './repositories/match.repository.js';
import { createPredictionRepository } from './repositories/prediction.repository.js';
import { createAiUsageRepository } from './repositories/aiUsage.repository.js';
import { createMatchStateCache } from './services/matchCache.js';
import { createPredictionService } from './services/prediction.service.js';
import { createMatchSimulator } from './simulator/matchSimulator.js';
import { createWebSocketHub } from './websocket/wsHub.js';
import { createAiProvider } from './ai/provider.js';
import { createCommentaryWorker } from './jobs/commentaryWorker.js';
import { createRetentionJob } from './jobs/retentionJob.js';

async function bootstrap() {
  const config = getConfig();
  const prisma = getPrismaClient();
  const startedAtMs = Date.now();

  try {
    await prisma.$connect();
    logger.info('Connected to PostgreSQL');
  } catch (err) {
    logger.warn('PostgreSQL is not reachable at startup; health endpoint will report disconnected', {
      reason: err?.code || 'CONNECTION_ERROR',
    });
  }

  const matchRepository = createMatchRepository(prisma);
  const ballRepository = createBallRepository(prisma);
  const predictionRepository = createPredictionRepository(prisma);
  const aiUsageRepository = createAiUsageRepository(prisma);
  const matchCache = createMatchStateCache({ matchRepository, ballRepository });

  const aiProvider = createAiProvider(config.ai, { aiUsageRepository });

  const demoSimulator = createMatchSimulator({
    matchId: config.demoMatchId,
    ballRepository,
    matchRepository,
    intervalMs: config.simulator.intervalMs,
  });

  // Track seq progression so /api/health returns 503 if a LIVE simulator ever stalls.
  let lastObservedSeq = null;
  let lastProgressAtMs = startedAtMs;
  let lastBallAt = null;

  const simulatorRegistry = new Map([[config.demoMatchId, demoSimulator]]);
  const server = http.createServer();

  // Attach native WebSocket hub on /ws and decouple simulator via EventEmitter.
  const wsHub = createWebSocketHub({
    server,
    ballRepository,
    path: '/ws',
  });

  const retentionJob = createRetentionJob({
    prisma,
    retentionDays: config.storage.ballRetentionDays,
    intervalMs: config.storage.retentionIntervalMs,
    sizeLimitMb: config.storage.dbSizeLimitMb,
    aiUsageRepository,
  });

  const getSimulatorHealth = async () => {
    const cached = await matchCache.getMatchState(config.demoMatchId);
    const simStatus = demoSimulator.getStatus();
    if (!cached) {
      return {
        matchId: config.demoMatchId,
        status: 'missing',
        running: simStatus.running,
        lastSeq: 0,
        lastBallAt: null,
        lastProgressAtMs,
        startedAtMs,
      };
    }

    const currentSeq = cached.match.lastSeq;
    if (lastObservedSeq === null || currentSeq > lastObservedSeq) {
      lastObservedSeq = currentSeq;
      if (cached.latestBall?.createdAt) {
        lastBallAt = new Date(cached.latestBall.createdAt).toISOString();
      }
      lastProgressAtMs = Math.max(
        lastProgressAtMs,
        cached.latestBall?.createdAt ? new Date(cached.latestBall.createdAt).getTime() : startedAtMs,
      );
    }

    return {
      matchId: config.demoMatchId,
      status: String(cached.match.status).toLowerCase(),
      running: simStatus.running,
      lastSeq: currentSeq,
      lastBallAt,
      lastProgressAtMs,
      startedAtMs,
    };
  };

  const app = createApp({
    config,
    matchRepository,
    ballRepository,
    predictionRepository,
    aiUsageRepository,
    matchCache,
    simulatorRegistry,
    wsHub,
    aiProvider,
    getSimulatorHealth,
    getDatabaseSizeMb: () => retentionJob.getDatabaseSizeMb(),
    getAiQuotaSummary: () => aiUsageRepository.getSummary(),
  });
  server.on('request', app);

  const predictionService = createPredictionService({
    matchRepository,
    predictionRepository,
    wsHub,
  });

  const commentaryWorker = createCommentaryWorker({
    prisma,
    aiProvider,
    wsHub,
    batchSize: config.ai.commentaryBatchSize,
  });

  demoSimulator.on('ball', (result) => {
    const { ball, overCompleted } = result;

    // 1. Update in-memory match cache strictly post-commit (reduces DB egress!).
    matchCache.applyCommittedBall(result);
    if (lastObservedSeq === null || ball.seq > lastObservedSeq) {
      lastObservedSeq = ball.seq;
      lastProgressAtMs = Date.now();
      lastBallAt = new Date(ball.createdAt || Date.now()).toISOString();
    }

    // 2. Broadcast committed ball immediately (never wait for AI or scoring!).
    wsHub.publishBall(ball);

    // 3. Fire-and-forget async batched commentary worker (only calls AI while clients connected).
    commentaryWorker.enqueue(ball);

    // 4. Score completed over idempotently and broadcast updated leaderboard.
    if (overCompleted) {
      void predictionService
        .scoreOverAndBroadcast({
          matchId: ball.matchId,
          cycleId: ball.cycleId,
          innings: ball.innings,
          over: ball.over,
        })
        .catch((err) => {
          logger.error('Failed to score completed over', {
            matchId: ball.matchId,
            over: ball.over,
            message: err?.message,
          });
        });
    }
  });

  server.listen(config.port, async () => {
    logger.info('Krikbuzz Live server listening', {
      port: config.port,
      env: config.nodeEnv,
      demoMatchId: config.demoMatchId,
      wsPath: '/ws',
      aiProviders: aiProvider.providers,
      aiConfigured: aiProvider.isConfigured,
      aiDailyLimits: config.ai.providerDailyLimits,
      aiFeatureLimits: config.ai.featureDailyLimits,
      commentaryBatchSize: config.ai.commentaryBatchSize,
      ballRetentionDays: config.storage.ballRetentionDays,
    });

    retentionJob.start();

    if (config.simulator.autoStart) {
      await demoSimulator.autoStart();
    }
  });

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Graceful shutdown initiated', { signal });

    const forceExitTimer = setTimeout(() => {
      logger.error('Graceful shutdown timed out; forcing exit');
      process.exit(1);
    }, 10000);
    forceExitTimer.unref?.();

    demoSimulator.stop();
    retentionJob.stop();
    await wsHub.close();
    await new Promise((resolve) => server.close(resolve));
    await disconnectPrisma();
    logger.info('Shutdown complete');
    process.exit(0);
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Fatal startup error', { message: err?.message });
  process.exit(1);
});
