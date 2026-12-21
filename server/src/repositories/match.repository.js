import { getPrismaClient } from '../config/prisma.js';

export function createMatchRepository(prisma = getPrismaClient()) {
  return {
    async findAll() {
      return prisma.match.findMany({
        orderBy: { id: 'asc' },
      });
    },

    async findById(id) {
      return prisma.match.findUnique({
        where: { id },
      });
    },

    async updateStatus(matchId, status, tx = prisma) {
      return tx.match.update({
        where: { id: matchId },
        data: { status },
      });
    },

    /**
     * Atomically allocate the next monotonic sequence number for a match.
     * Used by ball persistence inside a database transaction.
     */
    async allocateNextSeq(matchId, tx = prisma) {
      const updated = await tx.match.update({
        where: { id: matchId },
        data: {
          lastSeq: { increment: 1 },
        },
        select: {
          lastSeq: true,
        },
      });
      return updated.lastSeq;
    },
  };
}
