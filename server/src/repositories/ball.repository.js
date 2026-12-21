import { getPrismaClient } from '../config/prisma.js';

export function createBallRepository(prisma = getPrismaClient()) {
  return {
    async findSinceSeq(matchId, since = 0, limit = 100) {
      return prisma.ball.findMany({
        where: {
          matchId,
          seq: { gt: since },
        },
        orderBy: {
          seq: 'asc',
        },
        take: limit,
      });
    },

    async findLatestByMatch(matchId) {
      return prisma.ball.findFirst({
        where: { matchId },
        orderBy: { seq: 'desc' },
      });
    },

    async countByMatch(matchId) {
      return prisma.ball.count({
        where: { matchId },
      });
    },
  };
}
