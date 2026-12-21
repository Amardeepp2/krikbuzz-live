import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { resolveTestDatabaseUrl } from '../../scripts/ensure-test-db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export function getTestDatabaseUrl() {
  const url = resolveTestDatabaseUrl();
  if (!url) return null;
  const parsed = new URL(url);
  if (!parsed.pathname.endsWith('_test')) {
    throw new Error(
      `Refusing to run integration tests against non-test database "${parsed.pathname}"`,
    );
  }
  return url;
}

export function createTestPrisma() {
  const url = getTestDatabaseUrl();
  if (!url) {
    throw new Error('Test database URL is not configured');
  }
  process.env.DATABASE_URL = url;
  return new PrismaClient({
    datasources: { db: { url } },
  });
}

export async function resetTestMatch(prisma, matchConfig = {}) {
  const id = matchConfig.id || `test-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  await prisma.match.deleteMany({ where: { id } });
  return prisma.match.create({
    data: {
      id,
      name: matchConfig.name || 'Test Mavericks vs Test Challengers',
      format: matchConfig.format || 'T20',
      teamA: matchConfig.teamA || 'Mumbai Mavericks',
      teamB: matchConfig.teamB || 'Chennai Challengers',
      totalOvers: matchConfig.totalOvers ?? 2,
      status: matchConfig.status || 'LIVE',
      currentCycle: 1,
      currentInnings: 1,
      currentOver: 0,
      lastSeq: 0,
    },
  });
}
