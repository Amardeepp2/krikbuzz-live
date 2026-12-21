import { PrismaClient } from '@prisma/client';

let prismaInstance = null;

/**
 * Return the singleton PrismaClient instance.
 * Lazy initialization prevents side effects when importing modules in unit tests.
 */
export function getPrismaClient() {
  if (!prismaInstance) {
    prismaInstance = new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });
  }
  return prismaInstance;
}

export async function disconnectPrisma() {
  if (prismaInstance) {
    await prismaInstance.$disconnect();
    prismaInstance = null;
  }
}

export async function checkDatabaseConnection(client = getPrismaClient()) {
  try {
    await client.$queryRaw`SELECT 1`;
    return { connected: true };
  } catch {
    return { connected: false };
  }
}
