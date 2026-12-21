export function createMatchController({ matchService }) {
  return {
    async list(_req, res) {
      const result = await matchService.listMatches();
      return res.status(200).json(result);
    },

    async getById(req, res) {
      const result = await matchService.getMatchById(req.validated.params.id);
      return res.status(200).json(result);
    },

    async getBalls(req, res) {
      const { id } = req.validated.params;
      const { since, limit } = req.validated.query;
      const result = await matchService.getBallsSince(id, { since, limit });
      return res.status(200).json(result);
    },

    async getScoreboard(req, res) {
      const result = await matchService.getScoreboard(req.validated.params.id);
      return res.status(200).json(result);
    },

    async simulate(req, res) {
      const { id } = req.validated.params;
      const { action } = req.validated.body;
      const result = await matchService.controlSimulation(id, action);
      return res.status(200).json(result);
    },
  };
}
