import { notFound } from '../utils/errors.js';

export function createPredictionService({
  matchRepository,
  predictionRepository,
  wsHub = null,
}) {
  return {
    async submitPrediction({ userId, matchId, innings, over, bucket }) {
      const prediction = await predictionRepository.createLockedPrediction({
        userId,
        matchId,
        innings,
        over,
        bucket,
      });

      return {
        prediction: {
          id: prediction.id,
          userId: prediction.userId,
          matchId: prediction.matchId,
          cycleId: prediction.cycleId,
          innings: prediction.innings,
          over: prediction.over,
          bucket: prediction.bucket,
          points: prediction.points,
          status: String(prediction.status).toLowerCase(),
          createdAt: prediction.createdAt,
          scoredAt: prediction.scoredAt,
        },
      };
    },

    async getLeaderboard(matchId) {
      const match = await matchRepository.findById(matchId);
      if (!match) {
        throw notFound(`Match "${matchId}" not found`);
      }

      const leaderboard = await predictionRepository.getLeaderboard(matchId);
      return {
        matchId,
        leaderboard,
      };
    },

    async getUserPredictions({ userId, matchId }) {
      const match = await matchRepository.findById(matchId);
      if (!match) {
        throw notFound(`Match "${matchId}" not found`);
      }

      const [leaderboard, predictions] = await Promise.all([
        predictionRepository.getLeaderboard(matchId),
        predictionRepository.findByUserAndMatch(userId, matchId),
      ]);

      const standing = leaderboard.find((entry) => entry.userId === userId) || null;

      return {
        matchId,
        standing,
        predictions: predictions.map((p) => ({
          id: p.id,
          cycleId: p.cycleId,
          innings: p.innings,
          over: p.over,
          bucket: p.bucket,
          points: p.points,
          status: String(p.status).toLowerCase(),
          createdAt: p.createdAt,
          scoredAt: p.scoredAt,
        })),
      };
    },

    async scoreOverAndBroadcast({ matchId, cycleId, innings, over }) {
      const result = await predictionRepository.scoreCompletedOver({
        matchId,
        cycleId,
        innings,
        over,
      });

      if (result.scored && wsHub) {
        const leaderboard = await predictionRepository.getLeaderboard(matchId);
        wsHub.publishEvent(matchId, {
          type: 'leaderboard',
          matchId,
          scoredOver: { cycleId, innings, over, totalRuns: result.totalRuns },
          leaderboard,
        });
      }

      return result;
    },
  };
}
