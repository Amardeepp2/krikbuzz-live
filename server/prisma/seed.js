import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env first, then allow server/.env overrides if present.
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const prisma = new PrismaClient();

function getRequiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable for seeding: ${name}`);
  }
  return value;
}

async function seedDemoMatch() {
  const matchId = process.env.DEMO_MATCH_ID?.trim() || 'demo';
  const name = process.env.DEMO_MATCH_NAME?.trim() || 'Mumbai Mavericks vs Chennai Challengers';
  const format = process.env.DEMO_MATCH_FORMAT?.trim() || 'T20';
  const teamA = process.env.DEMO_TEAM_A?.trim() || 'Mumbai Mavericks';
  const teamB = process.env.DEMO_TEAM_B?.trim() || 'Chennai Challengers';
  const totalOvers = Number.parseInt(process.env.DEMO_TOTAL_OVERS || '20', 10);

  if (!Number.isInteger(totalOvers) || totalOvers < 1) {
    throw new Error('DEMO_TOTAL_OVERS must be a positive integer');
  }

  // Idempotent upsert: preserves live sequence/cycle state if already running.
  const match = await prisma.match.upsert({
    where: { id: matchId },
    update: {
      name,
      format,
      teamA,
      teamB,
      totalOvers,
    },
    create: {
      id: matchId,
      name,
      format,
      teamA,
      teamB,
      totalOvers,
      status: 'LIVE',
      currentCycle: 1,
      currentInnings: 1,
      currentOver: 0,
      lastSeq: 0,
    },
  });

  console.log(`Seeded match: id=${match.id}, name="${match.name}", status=${match.status}, lastSeq=${match.lastSeq}`);
  return match;
}

async function seedAdminUser() {
  const email = getRequiredEnv('ADMIN_EMAIL').toLowerCase();
  const password = getRequiredEnv('ADMIN_PASSWORD');
  const name = process.env.ADMIN_NAME?.trim() || 'Match Admin';
  const rounds = Number.parseInt(process.env.BCRYPT_ROUNDS || '12', 10);

  if (password.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters long');
  }
  if (!Number.isInteger(rounds) || rounds < 10 || rounds > 15) {
    throw new Error('BCRYPT_ROUNDS must be an integer between 10 and 15');
  }

  const passwordHash = await bcrypt.hash(password, rounds);

  const admin = await prisma.user.upsert({
    where: { email },
    update: {
      name,
      role: 'ADMIN',
      passwordHash,
    },
    create: {
      name,
      email,
      passwordHash,
      role: 'ADMIN',
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
  });

  // Never log passwords or password hashes.
  console.log(`Seeded admin user: id=${admin.id}, email=${admin.email}, role=${admin.role}`);
  return admin;
}

async function main() {
  if (!process.env.DATABASE_URL?.trim()) {
    throw new Error('DATABASE_URL is not set. Configure it in the root .env file before running db:seed.');
  }

  await seedDemoMatch();
  await seedAdminUser();
  console.log('Database seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Database seed failed:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
