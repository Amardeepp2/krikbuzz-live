import { badRequest, notFound } from '../utils/errors.js';
import { serializeBall, serializeMatch } from '../utils/serializers.js';
import { buildScoreboard } from '../simulator/scoring.js';

export function createMatchService({
  matchRepository,
  ballRepository,
  matchCache = null,
  simulatorRegistry = null,
}) {
  return {
    async listMatches() {
      const matches = await matchRepository.findAll();
      return {
        matches: matches.map((match) => serializeMatch(match)),
      };
    },

    async getMatchById(matchId) {
      if (matchCache) {
        const cached = await matchCache.getMatchState(matchId);
        if (!cached) {
          throw notFound(`Match "${matchId}" not found`);
        }
        return {
          match: serializeMatch(cached.match, {
            totalBalls: cached.totalBalls,
            latestBall: cached.latestBall ? serializeBall(cached.latestBall) : null,
          }),
        };
      }

      const match = await matchRepository.findById(matchId);
      if (!match) {
        throw notFound(`Match "${matchId}" not found`);
      }

      const [latestBall, totalBalls] = await Promise.all([
        ballRepository.findLatestByMatch(matchId),
        ballRepository.countByMatch(matchId),
      ]);

      return {
        match: serializeMatch(match, {
          totalBalls,
          latestBall: latestBall ? serializeBall(latestBall) : null,
        }),
      };
    },

    async getBallsSince(matchId, { since = 0, limit = 100 } = {}) {
      const match = matchCache
        ? (await matchCache.getMatchState(matchId))?.match
        : await matchRepository.findById(matchId);
      if (!match) {
        throw notFound(`Match "${matchId}" not found`);
      }

      const balls = await ballRepository.findSinceSeq(matchId, since, limit);
      const serialized = balls.map(serializeBall);
      const lastSeq = serialized.length > 0 ? serialized[serialized.length - 1].seq : since;

      return {
        matchId,
        since,
        count: serialized.length,
        lastSeq,
        currentMatchSeq: match.lastSeq,
        balls: serialized,
      };
    },

    async getScoreboard(matchId) {
      if (matchCache) {
        const cached = await matchCache.getMatchState(matchId);
        if (!cached) {
          throw notFound(`Match "${matchId}" not found`);
        }
        return { scoreboard: cached.scoreboard };
      }

      const match = await matchRepository.findById(matchId);
      if (!match) {
        throw notFound(`Match "${matchId}" not found`);
      }

      const cycleBalls = await ballRepository.findByCycle(matchId, match.currentCycle);
      return {
        scoreboard: buildScoreboard(match, cycleBalls),
      };
    },

    async controlSimulation(matchId, action) {
      const match = await matchRepository.findById(matchId);
      if (!match) {
        throw notFound(`Match "${matchId}" not found`);
      }

      const simulator = simulatorRegistry?.get(matchId);
      if (!simulator) {
        throw badRequest(`No simulator configured for match "${matchId}"`);
      }

      let simulatorStatus;
      if (action === 'start') {
        simulatorStatus = await simulator.start();
      } else if (action === 'pause') {
        simulatorStatus = await simulator.pause();
      } else if (action === 'resume') {
        simulatorStatus = await simulator.resume();
      } else {
        throw badRequest(`Unsupported simulation action: ${action}`);
      }

      const updatedMatch = await matchRepository.findById(matchId);
      if (matchCache && updatedMatch) {
        matchCache.updateMatchMetadata(updatedMatch);
      }

      return {
        action,
        match: serializeMatch(updatedMatch),
        simulator: simulatorStatus,
      };
    },
  };
}
