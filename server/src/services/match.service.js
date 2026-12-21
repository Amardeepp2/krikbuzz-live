import { notFound } from '../utils/errors.js';
import { serializeBall, serializeMatch } from '../utils/serializers.js';

export function createMatchService({ matchRepository, ballRepository }) {
  return {
    async listMatches() {
      const matches = await matchRepository.findAll();
      return {
        matches: matches.map((match) => serializeMatch(match)),
      };
    },

    async getMatchById(matchId) {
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
      const match = await matchRepository.findById(matchId);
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
  };
}
