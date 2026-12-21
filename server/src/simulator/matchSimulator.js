import { EventEmitter } from 'node:events';
import { logger } from '../config/logger.js';

/**
 * Autonomous cricket match ball simulator.
 *
 * Completely decoupled from WebSocket broadcasting: emits `ball` events only
 * AFTER PostgreSQL has committed the delivery transaction.
 */
export function createMatchSimulator({
  matchId,
  ballRepository,
  matchRepository,
  intervalMs = 2500,
  rng = Math.random,
}) {
  const emitter = new EventEmitter();
  let timer = null;
  let running = false;
  let inFlight = false;
  let ticks = 0;
  let lastError = null;
  let lastBallSeq = null;
  let lastTickAt = null;

  async function executeTick({ respectPaused = true, outcome = null, rng: tickRng = rng } = {}) {
    if (inFlight) {
      return null;
    }
    inFlight = true;

    try {
      const result = await ballRepository.persistNextDelivery(matchId, {
        outcome,
        rng: tickRng,
        respectPaused,
      });

      if (!result) {
        lastError = `Match "${matchId}" not found`;
        logger.warn('Simulator tick skipped: match not found', { matchId });
        return null;
      }

      if (result.skipped) {
        return result;
      }

      ticks += 1;
      lastError = null;
      lastBallSeq = result.ball.seq;
      lastTickAt = new Date().toISOString();

      // Emit ONLY after the database transaction has committed.
      emitter.emit('ball', result);
      return result;
    } catch (err) {
      lastError = err?.message || 'Simulator error';
      logger.error('Simulator tick failed; loop will continue', {
        matchId,
        message: lastError,
      });
      return null;
    } finally {
      inFlight = false;
    }
  }

  function startLoop() {
    // Guard against accidentally starting duplicate simulator loops.
    if (timer !== null) {
      return;
    }
    running = true;
    timer = setInterval(() => {
      void executeTick({ respectPaused: true });
    }, intervalMs);
    timer.unref?.();
    logger.info('Match simulator loop started', { matchId, intervalMs });
  }

  function stopLoop() {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
    running = false;
    logger.info('Match simulator loop stopped', { matchId });
  }

  return {
    on: (...args) => emitter.on(...args),
    off: (...args) => emitter.off(...args),

    async start() {
      const match = await matchRepository.findById(matchId);
      if (!match) {
        logger.warn('Cannot start simulator: match not found', { matchId });
        return this.getStatus();
      }
      if (match.status === 'PAUSED') {
        await matchRepository.updateStatus(matchId, 'LIVE');
      }
      startLoop();
      return this.getStatus();
    },

    async pause() {
      stopLoop();
      await matchRepository.updateStatus(matchId, 'PAUSED');
      return this.getStatus();
    },

    async resume() {
      await matchRepository.updateStatus(matchId, 'LIVE');
      startLoop();
      return this.getStatus();
    },

    /**
     * Auto-start respecting the persisted Match.status so a paused match stays paused
     * after a server restart, while a LIVE match resumes autonomously.
     */
    async autoStart() {
      const match = await matchRepository.findById(matchId);
      if (!match) {
        logger.warn('Auto-start skipped: match not found', { matchId });
        return this.getStatus();
      }
      if (match.status === 'PAUSED') {
        logger.info('Auto-start skipped: match is persisted as PAUSED', { matchId });
        return this.getStatus();
      }
      startLoop();
      return this.getStatus();
    },

    /**
     * Graceful shutdown helper: halts timer without changing persisted Match.status.
     */
    stop() {
      stopLoop();
    },

    /**
     * Execute a single committed delivery (useful in deterministic tests).
     */
    async tickOnce(options = {}) {
      return executeTick({ respectPaused: false, ...options });
    },

    getStatus() {
      return {
        matchId,
        running,
        inFlight,
        intervalMs,
        ticks,
        lastBallSeq,
        lastTickAt,
        lastError,
      };
    },
  };
}
