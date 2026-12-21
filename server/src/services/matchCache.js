import { buildScoreboard } from '../simulator/scoring.js';

/**
 * In-memory cache of the active match state & computed scoreboard.
 *
 * Purpose: dramatically reduce PostgreSQL read/egress transfer on free-tier hosting.
 * Authority: PostgreSQL remains the single source of truth. The cache is hydrated
 * from DB on cold start/miss and updated strictly AFTER a ball transaction commits.
 */
export function createMatchStateCache({ matchRepository, ballRepository }) {
  const entries = new Map(); // matchId -> { match, cycleBalls, scoreboard, totalBalls, latestBall, updatedAt }

  async function hydrate(matchId) {
    const match = await matchRepository.findById(matchId);
    if (!match) {
      entries.delete(matchId);
      return null;
    }

    const [cycleBalls, totalBalls] = await Promise.all([
      ballRepository.findByCycle(matchId, match.currentCycle),
      ballRepository.countByMatch(matchId),
    ]);

    const latestBall = cycleBalls.length > 0 ? cycleBalls[cycleBalls.length - 1] : null;
    const scoreboard = buildScoreboard(match, cycleBalls);
    const entry = {
      match,
      cycleBalls,
      scoreboard,
      totalBalls,
      latestBall,
      updatedAt: Date.now(),
    };
    entries.set(matchId, entry);
    return entry;
  }

  return {
    async getMatchState(matchId) {
      const cached = entries.get(matchId);
      if (cached) {
        return cached;
      }
      return hydrate(matchId);
    },

    /**
     * Update cache immediately AFTER a delivery transaction commits to PostgreSQL.
     */
    applyCommittedBall({ ball, match, startedNewCycle = false }) {
      const existing = entries.get(match.id);
      if (!existing) {
        // Hydrate lazily on next read so we never invent partial state.
        return null;
      }

      const nextCycleBalls = startedNewCycle
        ? [ball]
        : existing.cycleBalls[0]?.cycleId === match.currentCycle || existing.cycleBalls.length === 0
          ? [...existing.cycleBalls, ball]
          : [ball];

      const scoreboard = buildScoreboard(match, nextCycleBalls);
      const updated = {
        match,
        cycleBalls: nextCycleBalls,
        scoreboard,
        totalBalls: existing.totalBalls + 1,
        latestBall: ball,
        updatedAt: Date.now(),
      };
      entries.set(match.id, updated);
      return updated;
    },

    updateMatchMetadata(match) {
      const existing = entries.get(match.id);
      if (!existing) return;
      existing.match = match;
      existing.scoreboard = buildScoreboard(match, existing.cycleBalls);
      existing.updatedAt = Date.now();
    },

    invalidate(matchId) {
      entries.delete(matchId);
    },

    clear() {
      entries.clear();
    },
  };
}
