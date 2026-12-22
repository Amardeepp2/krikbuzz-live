import { spawn } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { resolveTestDatabaseUrl } from './ensure-test-db.js';

const PORT = 3099;
const MATCH_ID = 'qa_restart_match';
const testDbUrl = resolveTestDatabaseUrl();

if (!testDbUrl || !new URL(testDbUrl).pathname.endsWith('_test')) {
  throw new Error('Refusing to run restart QA against non-test database');
}

const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });

function spawnServerNoAi() {
  return spawn(process.execPath, ['src/server.js'], {
    cwd: 'server',
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(PORT),
      DATABASE_URL: testDbUrl,
      JWT_SECRET: 'qa-restart-test-only-jwt-secret-at-least-32-chars',
      DEMO_MATCH_ID: MATCH_ID,
      SIMULATOR_INTERVAL_MS: '600',
      SIMULATOR_AUTO_START: 'true',
      AI_PROVIDER: 'none',
      GROQ_API_KEY: '',
      GEMINI_API_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitForHealth(timeoutMs = 15_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/api/health`);
      if (res.ok) return await res.json();
    } catch {
      // still booting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server failed to become healthy in time');
}

async function waitForSeqAtLeast(targetSeq, timeoutMs = 15_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const res = await fetch(`http://127.0.0.1:${PORT}/api/matches/${MATCH_ID}/scoreboard`);
    if (res.ok) {
      const data = await res.json();
      if (data.scoreboard.lastSeq >= targetSeq) {
        return data.scoreboard;
      }
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for seq >= ${targetSeq}`);
}

async function stopProcess(proc) {
  if (!proc || proc.killed) return;
  proc.kill('SIGTERM');
  await new Promise((resolve) => {
    const t = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
      resolve();
    }, 3000);
    proc.once('exit', () => {
      clearTimeout(t);
      resolve();
    });
  });
}

try {
  await prisma.match.deleteMany({ where: { id: MATCH_ID } });
  await prisma.match.create({
    data: {
      id: MATCH_ID,
      name: 'QA Restart Test Match',
      format: 'T20',
      teamA: 'Mumbai Mavericks',
      teamB: 'Chennai Challengers',
      totalOvers: 20,
      status: 'LIVE',
      currentCycle: 1,
      currentInnings: 1,
      currentOver: 0,
      lastSeq: 0,
    },
  });

  // Boot server #1 with ALL AI keys stripped
  const s1Logs = [];
  const s1 = spawnServerNoAi();
  s1.stdout.on('data', (d) => s1Logs.push(d.toString()));
  s1.stderr.on('data', (d) => s1Logs.push(d.toString()));

  const h1 = await waitForHealth();
  const sb1 = await waitForSeqAtLeast(3);
  const seqBeforeRestart = sb1.lastSeq;
  const aiConfigured1 = s1Logs.join('').includes('"aiConfigured":false');
  console.log(`PASS | Server #1 (NO AI keys) flowing | health=${h1.status}, aiConfigured=${!aiConfigured1}, seqBeforeRestart=${seqBeforeRestart}`);

  // Verify fallback commentary persisted cleanly even with NO AI keys
  const fallbackCount = await prisma.aICommentary.count({
    where: { ball: { matchId: MATCH_ID }, status: 'FALLBACK' },
  });
  console.log(`${fallbackCount >= 2 ? 'PASS' : 'FAIL'} | Fallback commentary persisted with NO AI keys | count=${fallbackCount}`);

  // Kill server #1 (simulate crash / restart)
  await stopProcess(s1);
  await new Promise((r) => setTimeout(r, 400));

  // Boot server #2 on same test DB with NO AI keys
  const s2 = spawnServerNoAi();
  const h2 = await waitForHealth();
  const sb2 = await waitForSeqAtLeast(seqBeforeRestart + 3);
  await stopProcess(s2);

  const allBalls = await prisma.ball.findMany({
    where: { matchId: MATCH_ID },
    orderBy: { seq: 'asc' },
    select: { seq: true },
  });
  const seqs = allBalls.map((b) => b.seq);
  const contiguous = seqs.every((s, i) => s === i + 1);
  const resumed = sb2.lastSeq >= seqBeforeRestart + 3 && contiguous;
  console.log(`${resumed ? 'PASS' : 'FAIL'} | Restart recovery resumed seamlessly | health=${h2.status}, seqAfterRestart=${sb2.lastSeq}, contiguous=1..${seqs[seqs.length - 1]}`);

  if (!aiConfigured1 || fallbackCount < 2 || !resumed) {
    process.exitCode = 1;
  }
} finally {
  await prisma.match.deleteMany({ where: { id: MATCH_ID } });
  await prisma.$disconnect();
}
