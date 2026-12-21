import { AppError, notFound } from '../utils/errors.js';

function serializeChatMessage(msg) {
  return {
    id: msg.id,
    matchId: msg.matchId,
    userId: msg.userId,
    userName: msg.user?.name || 'Fan',
    text: msg.text,
    moderationStatus: String(msg.moderationStatus).toLowerCase(),
    createdAt: msg.createdAt,
  };
}

export function createChatService({
  matchRepository,
  chatRepository,
  moderationService,
  wsHub = null,
}) {
  return {
    async postMessage({ matchId, userId, text }) {
      const match = await matchRepository.findById(matchId);
      if (!match) {
        throw notFound(`Match "${matchId}" not found`);
      }

      // Moderate BEFORE persisting or broadcasting!
      const verdict = await moderationService.moderate(text);
      if (!verdict.allowed) {
        throw new AppError(
          422,
          'MODERATION_REJECTED',
          verdict.reason || 'Message rejected by moderation policy',
          { category: verdict.category },
        );
      }

      const saved = await chatRepository.createMessage({
        matchId,
        userId,
        text,
        moderationStatus: 'APPROVED',
      });

      const serialized = serializeChatMessage(saved);

      if (wsHub) {
        wsHub.publishEvent(matchId, {
          type: 'chat',
          matchId,
          message: serialized,
        });
      }

      return { message: serialized };
    },

    async listMessages(matchId, { limit = 50, before = null } = {}) {
      const match = await matchRepository.findById(matchId);
      if (!match) {
        throw notFound(`Match "${matchId}" not found`);
      }

      const rows = await chatRepository.listApprovedMessages(matchId, { limit, before });
      return {
        matchId,
        count: rows.length,
        nextBefore: rows.length === limit ? rows[0].createdAt.toISOString() : null,
        messages: rows.map(serializeChatMessage),
      };
    },
  };
}
