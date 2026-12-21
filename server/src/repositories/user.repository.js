import { getPrismaClient } from '../config/prisma.js';

export function createUserRepository(prisma = getPrismaClient()) {
  return {
    async findByEmail(email) {
      return prisma.user.findUnique({
        where: { email },
      });
    },

    async findById(id) {
      return prisma.user.findUnique({
        where: { id },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    },

    async create({ name, email, passwordHash, role = 'FAN' }) {
      return prisma.user.create({
        data: {
          name,
          email,
          passwordHash,
          role,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    },
  };
}
