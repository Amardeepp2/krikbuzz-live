import http from 'node:http';
import { createApp } from './app.js';
import { getConfig } from './config/env.js';
import { logger } from './config/logger.js';
import { disconnectPrisma, getPrismaClient } from './config/prisma.js';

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

  const app = createApp({ config });
  const server = http.createServer(app);

  server.listen(config.port, () => {
    logger.info('Krikbuzz Live server listening', {
      port: config.port,
      env: config.nodeEnv,
      demoMatchId: config.demoMatchId,
    });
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
