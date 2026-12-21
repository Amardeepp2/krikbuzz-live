import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

/**
 * Derive a separate test database URL from TEST_DATABASE_URL or by replacing
 * the database name in DATABASE_URL with `<dbname>_test`.
 * Never prints URLs or credentials.
 */
export function resolveTestDatabaseUrl() {
  const explicit = process.env.TEST_DATABASE_URL?.trim();
  if (explicit) {
    return explicit;
  }

  const base = process.env.DATABASE_URL?.trim();
  if (!base) {
    return null;
  }

  const parsed = new URL(base);
  const currentDb = parsed.pathname.replace(/^\//, '') || 'krikbuzz_live';
  parsed.pathname = currentDb.endsWith('_test') ? `/${currentDb}` : `/${currentDb}_test`;
  return parsed.toString();
}

async function main() {
  const baseUrl = process.env.DATABASE_URL?.trim();
  const testUrl = resolveTestDatabaseUrl();

  if (!baseUrl || !testUrl) {
    throw new Error('DATABASE_URL must be configured in root .env');
  }

  const baseDbName = new URL(baseUrl).pathname.replace(/^\//, '');
  const testDbName = new URL(testUrl).pathname.replace(/^\//, '');

  if (!/^[a-zA-Z0-9_]+$/.test(testDbName)) {
    throw new Error('Derived test database name contains unsupported characters');
  }
  if (baseDbName === testDbName) {
    throw new Error('Test database must be separate from the primary database');
  }

  const adminPrisma = new PrismaClient({
    datasources: { db: { url: baseUrl } },
  });

  try {
    const existing = await adminPrisma.$queryRawUnsafe(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      testDbName,
    );
    if (existing.length === 0) {
      await adminPrisma.$executeRawUnsafe(`CREATE DATABASE "${testDbName}"`);
      console.log(`Created separate test database: ${testDbName}`);
    } else {
      console.log(`Test database already exists: ${testDbName}`);
    }
  } finally {
    await adminPrisma.$disconnect();
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  main().catch((err) => {
    console.error('Failed to ensure test database:', err.message);
    process.exitCode = 1;
  });
}
