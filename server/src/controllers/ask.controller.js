import { notFound } from '../utils/errors.js';

export function createAskController({ askMatchService }) {
  return {
    async ask(req, res) {
      const { id: matchId } = req.validated.params;
      const { question } = req.validated.body;
      const result = await askMatchService.ask({ matchId, question });
      if (!result) {
        throw notFound(`Match "${matchId}" not found`);
      }
      return res.status(200).json(result);
    },
  };
}
