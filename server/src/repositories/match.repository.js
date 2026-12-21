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

    /**
     * Atomically allocate the next monotonic sequence number for a match.
     * Used by Stage 2 ball persistence inside a database transaction.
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
