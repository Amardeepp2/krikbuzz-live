import { getPrismaClient } from '../config/prisma.js';

export function createChatRepository(prisma = getPrismaClient()) {
  return {
    async createMessage({ matchId, userId, text, moderationStatus = 'APPROVED' }) {
      return prisma.chatMessage.create({
        data: {
          matchId,
          userId,
          text,
          moderationStatus,
        },
        include: {
          user: {
            select: { id: true, name: true },
          },
        },
      });
    },

    async listApprovedMessages(matchId, { limit = 50, before = null } = {}) {
      const where = {
        matchId,
        moderationStatus: 'APPROVED',
      };
      if (before) {
        where.createdAt = { lt: new Date(before) };
      }

      const rows = await prisma.chatMessage.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit,
        include: {
          user: {
            select: { id: true, name: true },
          },
        },
      });

      // Return oldest -> newest for natural chat rendering
      return rows.reverse();
    },
  };
}
