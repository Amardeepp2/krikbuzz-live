export function createChatController({ chatService }) {
  return {
    async post(req, res) {
      const result = await chatService.postMessage({
        matchId: req.validated.params.id,
        userId: req.user.id,
        text: req.validated.body.text,
      });
      return res.status(201).json(result);
    },

    async list(req, res) {
      const { id } = req.validated.params;
      const { limit, before } = req.validated.query;
      const result = await chatService.listMessages(id, { limit, before });
      return res.status(200).json(result);
    },
  };
}
