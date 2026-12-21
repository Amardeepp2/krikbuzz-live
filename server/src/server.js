import http from 'node:http';
import { createApp } from './app.js';
import { getConfig } from './config/env.js';
import { logger } from './config/logger.js';
import { disconnectPrisma, getPrismaClient } from './config/prisma.js';
import { createBallRepository } from './repositories/ball.repository.js';
import { createMatchRepository } from './repositories/match.repository.js';
import { createMatchSimulator } from './simulator/matchSimulator.js';
import { createWebSocketHub } from './websocket/wsHub.js';

async function bootstrap() {
  const config = getConfig();
  const prisma = getPrismaClient();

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

  const demoSimulator = createMatchSimulator({
    matchId: config.demoMatchId,
    ballRepository,
    matchRepository,
    intervalMs: config.simulator.intervalMs,
  });

  const simulatorRegistry = new Map([[config.demoMatchId, demoSimulator]]);
  const app = createApp({ config, matchRepository, ballRepository, simulatorRegistry });
  const server = http.createServer(app);

  // Attach native WebSocket hub on /ws and decouple simulator via EventEmitter.
  const wsHub = createWebSocketHub({
    server,
    ballRepository,
    path: '/ws',
  });

  demoSimulator.on('ball', ({ ball }) => {
    wsHub.publishBall(ball);
  });

  server.listen(config.port, async () => {
    logger.info('Krikbuzz Live server listening', {
      port: config.port,
      env: config.nodeEnv,
      demoMatchId: config.demoMatchId,
      wsPath: '/ws',
    });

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
