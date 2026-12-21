/**
 * Health & free-tier operational monitor used by UptimeRobot.
 *
 * Returns HTTP 503 if:
 * - PostgreSQL is unreachable, OR
 * - The LIVE demo simulator has stalled (`lastSeq` has not increased within `stallThresholdMs`).
 *
 * Intentionally paused matches stay HTTP 200 so planned pauses do not trigger false alerts.
 */
export function createHealthService({
  checkDatabase,
  getSimulatorHealth = null,
  getDatabaseSizeMb = null,
  getAiQuotaSummary = null,
  dbSizeLimitMb = 500,
  stallThresholdMs = 30_000,
  now = () => Date.now(),
}) {
  let cachedSize = null;
  let cachedSizeAt = 0;

  async function readDbSizeMb() {
    if (!getDatabaseSizeMb) return null;
    const current = now();
    if (cachedSize !== null && current - cachedSizeAt < 60_000) {
      return cachedSize;
    }
    try {
      cachedSize = await getDatabaseSizeMb();
      cachedSizeAt = current;
      return cachedSize;
    } catch {
      return null;
    }
  }

  return {
    async getHealth() {
      const dbResult = await checkDatabase();
      const dbConnected = Boolean(dbResult?.connected);

      let simulator = null;
      let stalled = false;

      if (dbConnected && getSimulatorHealth) {
        try {
          simulator = await getSimulatorHealth();
          if (simulator && simulator.status === 'live') {
            const refTime = simulator.lastProgressAtMs ?? simulator.startedAtMs ?? now();
            const stallMs = Math.max(0, now() - refTime);
            stalled = stallMs > stallThresholdMs;
            simulator = {
              matchId: simulator.matchId,
              status: simulator.status,
              running: simulator.running,
              lastSeq: simulator.lastSeq,
              lastBallAt: simulator.lastBallAt,
              stallSeconds: Math.floor(stallMs / 1000),
              stalled,
            };
          } else if (simulator) {
            simulator = {
              matchId: simulator.matchId,
              status: simulator.status,
              running: simulator.running,
              lastSeq: simulator.lastSeq,
              lastBallAt: simulator.lastBallAt,
              stallSeconds: 0,
              stalled: false,
            };
          }
        } catch {
          simulator = { stalled: true, status: 'unknown' };
          stalled = true;
        }
      }

      const dbSizeMb = dbConnected ? await readDbSizeMb() : null;
      const dbSizeOk = dbSizeMb === null ? true : dbSizeMb < dbSizeLimitMb * 0.9;

      let aiQuota = null;
      if (dbConnected && getAiQuotaSummary) {
        try {
          aiQuota = await getAiQuotaSummary();
        } catch {
          aiQuota = null;
        }
      }

      const healthy = dbConnected && !stalled;
      const body = {
        status: healthy ? 'ok' : stalled ? 'stalled' : 'error',
        database: dbConnected ? 'connected' : 'disconnected',
        uptime: Math.floor(process.uptime()),
        timestamp: new Date(now()).toISOString(),
      };

      if (dbSizeMb !== null) {
        body.storage = {
          dbSizeMb,
          limitMb: dbSizeLimitMb,
          withinLimit: dbSizeOk,
        };
      }
      if (simulator !== null) {
        body.simulator = simulator;
      }
      if (aiQuota !== null) {
        body.aiQuota = aiQuota;
      }

      return {
        httpStatus: healthy ? 200 : 503,
        body,
      };
    },
  };
}
