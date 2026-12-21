import { logger } from '../config/logger.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Storage retention & DB size guard job for free-tier PostgreSQL (500 MB cap).
 *
 * - Keeps only the last `retentionDays` (default 7) of historical `Ball` rows.
 * - Never deletes balls belonging to any match's active `currentCycle` so live
 *   scoreboards always stay complete.
 * - `AICommentary` rows cascade-delete with expired balls.
 * - Predictions and leaderboard points remain completely intact.
 * - Monitors `pg_database_size(current_database())` against `sizeLimitMb`.
 */
export function createRetentionJob({
  prisma,
  retentionDays = 7,
  intervalMs = 6 * 60 * 60 * 1000,
  sizeLimitMb = 500,
  aiUsageRepository = null,
}) {
  let timer = null;
  let lastRun = null;

  async function getDatabaseSizeMb() {
    const rows = await prisma.$queryRaw`
      SELECT (pg_database_size(current_database())::double precision / (1024.0 * 1024.0)) AS "sizeMb"
    `;
    const sizeMb = Number(rows?.[0]?.sizeMb || 0);
    return Math.round(sizeMb * 100) / 100;
  }

  async function cleanupNow(now = new Date()) {
    const cutoff = new Date(now.getTime() - retentionDays * MS_PER_DAY);
    const matches = await prisma.match.findMany({
      select: { id: true, currentCycle: true },
    });

    let deletedBalls = 0;
    for (const match of matches) {
      const deleted = await prisma.ball.deleteMany({
        where: {
          matchId: match.id,
          cycleId: { lt: match.currentCycle },
          createdAt: { lt: cutoff },
        },
      });
      deletedBalls += deleted.count;
    }

    let prunedUsageRows = 0;
    if (aiUsageRepository) {
      prunedUsageRows = await aiUsageRepository.pruneOlderThanDays(30, now);
    }

    const dbSizeMb = await getDatabaseSizeMb();
    const warnThresholdMb = Math.round(sizeLimitMb * 0.85 * 100) / 100;
    const withinLimit = dbSizeMb < warnThresholdMb;

    lastRun = {
      at: now.toISOString(),
      retentionDays,
      cutoff: cutoff.toISOString(),
      deletedBalls,
      prunedUsageRows,
      dbSizeMb,
      sizeLimitMb,
      withinLimit,
    };

    if (!withinLimit) {
      logger.warn('PostgreSQL database size approaching free-tier limit', lastRun);
    } else {
      logger.info('Retention cleanup completed', lastRun);
    }

    return lastRun;
  }

  function start() {
    if (timer !== null) return;
    void cleanupNow().catch((err) => {
      logger.warn('Initial retention cleanup failed', { message: err?.message });
    });
    timer = setInterval(() => {
      void cleanupNow().catch((err) => {
        logger.warn('Scheduled retention cleanup failed', { message: err?.message });
      });
    }, intervalMs);
    timer.unref?.();
  }

  function stop() {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  return {
    start,
    stop,
    cleanupNow,
    getDatabaseSizeMb,
    getLastRun: () => lastRun,
  };
}
