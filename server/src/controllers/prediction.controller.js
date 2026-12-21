export function createPredictionController({ predictionService }) {
  return {
    async create(req, res) {
      const { id: matchId } = req.validated.params;
      const { innings, over, bucket } = req.validated.body;
      const result = await predictionService.submitPrediction({
        userId: req.user.id,
        matchId,
        innings,
        over,
        bucket,
      });
      return res.status(201).json(result);
    },

    async leaderboard(req, res) {
      const result = await predictionService.getLeaderboard(req.validated.params.id);
      return res.status(200).json(result);
    },

    async myPredictions(req, res) {
      const result = await predictionService.getUserPredictions({
        userId: req.user.id,
        matchId: req.validated.params.id,
      });
      return res.status(200).json(result);
    },
  };
}
