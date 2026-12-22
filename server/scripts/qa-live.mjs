/**
 * Krikbuzz Live — Live QA & 50-Client WebSocket Load Test
 *
 * Works against localhost OR any deployed backend URL:
 *   node server/scripts/qa-live.mjs
 *   node server/scripts/qa-live.mjs --url https://your-backend.onrender.com
 *
 * Never prints tokens, passwords, or secrets.
 */

const urlArgIdx = process.argv.indexOf('--url');
const rawBase =
  urlArgIdx !== -1 && process.argv[urlArgIdx + 1]
    ? process.argv[urlArgIdx + 1]
    : process.env.QA_BASE_URL || 'http://localhost:3001';

const BASE_URL = rawBase.replace(/\/+$/, '');
const API = `${BASE_URL}/api`;
const WS_URL = BASE_URL.replace(/^http/i, 'ws') + '/ws';
const MATCH_ID = process.env.QA_MATCH_ID || 'demo';

const results = [];
function record(name, pass, evidence) {
  results.push({ name, pass, evidence });
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${name} | ${evidence}`);
}

async function apiReq(path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  let body = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    body = await res.json();
  }
  return { status: res.status, body };
}

function connectWs(since) {
  return new Promise((resolve, reject) => {
    const query =
      since === null || since === undefined
        ? `matchId=${encodeURIComponent(MATCH_ID)}`
        : `matchId=${encodeURIComponent(MATCH_ID)}&since=${encodeURIComponent(since)}`;
    const ws = new globalThis.WebSocket(`${WS_URL}?${query}`);
    const balls = [];
    const others = [];
    const ballReceipts = [];

    ws.addEventListener('message', (evt) => {
      const receivedAt = Date.now();
      const msg = JSON.parse(evt.data);
      if (msg.type === 'ball') {
        balls.push(msg);
        ballReceipts.push({ seq: msg.seq, publishedAt: msg.publishedAt, receivedAt });
      } else {
        others.push(msg);
      }
    });
    ws.addEventListener('open', () => resolve({ ws, balls, others, ballReceipts }), { once: true });
    ws.addEventListener('error', (err) => reject(err), { once: true });
  });
}

async function waitFor(predicate, timeoutMs = 20_000, intervalMs = 150) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return false;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(sorted.length - 1, idx))];
}

console.log(`\nRunning Live QA against: ${BASE_URL} (matchId=${MATCH_ID})\n`);

// 1. Contract: /api/health
const health = await apiReq('/health');
record(
  'Contract: GET /api/health',
  health.status === 200 &&
    health.body?.status === 'ok' &&
    health.body?.database === 'connected' &&
    health.body?.simulator?.stalled === false,
  `status=${health.status}, db=${health.body?.database}, seq=${health.body?.simulator?.lastSeq}, stalled=${health.body?.simulator?.stalled}, dbSizeMb=${health.body?.storage?.dbSizeMb}`,
);

// 2. Contract: Auth signup, duplicate 409, login, /me, role escalation blocked
const email = `qa-live-${Date.now()}@example.com`;
const password = 'QaTestPassword-123!';
const signup = await apiReq('/auth/signup', {
  method: 'POST',
  body: JSON.stringify({ name: 'Live QA', email, password, role: 'ADMIN' }),
});
record(
  'Contract: POST /api/auth/signup (role forced to fan)',
  signup.status === 201 &&
    typeof signup.body?.token === 'string' &&
    signup.body?.user?.role === 'fan' &&
    signup.body?.user?.passwordHash === undefined,
  `status=${signup.status}, role=${signup.body?.user?.role}, hasToken=${Boolean(signup.body?.token)}`,
);

const dup = await apiReq('/auth/signup', {
  method: 'POST',
  body: JSON.stringify({ name: 'Live QA Dup', email, password }),
});
record(
  'Contract: Duplicate signup rejected (409)',
  dup.status === 409 && dup.body?.error?.code === 'CONFLICT',
  `status=${dup.status}`,
);

const login = await apiReq('/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email, password }),
});
record(
  'Contract: POST /api/auth/login',
  login.status === 200 && typeof login.body?.token === 'string' && login.body?.user?.role === 'fan',
  `status=${login.status}`,
);

const token = login.body?.token;
const authHeaders = { Authorization: `Bearer ${token}` };

const me = await apiReq('/auth/me', { headers: authHeaders });
record(
  'Contract: GET /api/auth/me',
  me.status === 200 && me.body?.user?.email === email,
  `status=${me.status}`,
);

const adminBlocked = await apiReq(`/matches/${MATCH_ID}/simulate`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({ action: 'pause' }),
});
record(
  'RBAC: FAN blocked from POST /api/matches/:id/simulate (403)',
  adminBlocked.status === 403,
  `status=${adminBlocked.status}`,
);

// 3. Contract: Matches, Scoreboard, Balls Replay
const matches = await apiReq('/matches');
record(
  'Contract: GET /api/matches',
  matches.status === 200 && Array.isArray(matches.body?.matches) && matches.body.matches.some((m) => m.id === MATCH_ID),
  `status=${matches.status}, count=${matches.body?.matches?.length}`,
);

const matchDetail = await apiReq(`/matches/${MATCH_ID}`);
record(
  'Contract: GET /api/matches/:id',
  matchDetail.status === 200 && matchDetail.body?.match?.id === MATCH_ID,
  `status=${matchDetail.status}, lastSeq=${matchDetail.body?.match?.lastSeq}`,
);

const scoreboard = await apiReq(`/matches/${MATCH_ID}/scoreboard`);
const sb = scoreboard.body?.scoreboard;
const startSeq = sb?.lastSeq ?? 0;
record(
  'Contract: GET /api/matches/:id/scoreboard',
  scoreboard.status === 200 &&
    typeof sb?.runs === 'number' &&
    typeof sb?.wickets === 'number' &&
    typeof sb?.overs === 'string' &&
    typeof sb?.runRate === 'number',
  `status=${scoreboard.status}, score=${sb?.runs}/${sb?.wickets} (${sb?.overs} ov), seq=${startSeq}`,
);

const replayApi = await apiReq(`/matches/${MATCH_ID}/balls?since=${Math.max(0, startSeq - 3)}&limit=5`);
record(
  'Contract: GET /api/matches/:id/balls?since=',
  replayApi.status === 200 && Array.isArray(replayApi.body?.balls),
  `status=${replayApi.status}, count=${replayApi.body?.count}`,
);

// 4. Prediction valid + duplicate 409 + leaderboard + profile
const targetInnings = sb?.innings || 1;
const targetOver = Math.min(sb?.totalOvers || 20, (sb?.currentOver?.over || 1) + 2);
const predOk = await apiReq(`/matches/${MATCH_ID}/predictions`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({ innings: targetInnings, over: targetOver, bucket: '6-10' }),
});
const predDup = await apiReq(`/matches/${MATCH_ID}/predictions`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({ innings: targetInnings, over: targetOver, bucket: '11+' }),
});
record(
  'Predictions: valid submit (201) and duplicate rejected (409)',
  predOk.status === 201 && predDup.status === 409,
  `first=${predOk.status}, dup=${predDup.status}, Inn ${targetInnings} Ov ${targetOver}`,
);

const lb = await apiReq(`/matches/${MATCH_ID}/leaderboard`);
record(
  'Contract: GET /api/matches/:id/leaderboard',
  lb.status === 200 && Array.isArray(lb.body?.leaderboard),
  `status=${lb.status}, entries=${lb.body?.leaderboard?.length}`,
);

const myPreds = await apiReq(`/matches/${MATCH_ID}/predictions/me`, { headers: authHeaders });
record(
  'Contract: GET /api/matches/:id/predictions/me',
  myPreds.status === 200 && myPreds.body?.predictions?.length >= 1,
  `status=${myPreds.status}, myCount=${myPreds.body?.predictions?.length}`,
);

// 5. Chat rate limit (5 allowed, 6th rejected with 429 inside the 10s rolling window)
// Send concurrently so slow network + live LLM moderation cannot accidentally exceed 10s between msg #1 and #6.
// Note: rate limiter intentionally runs before moderation so spam cannot flood the AI moderator.
const chatResults = await Promise.all(
  Array.from({ length: 6 }, (_, idx) =>
    apiReq(`/matches/${MATCH_ID}/chat`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ text: `QA cheer ${idx + 1}!` }),
    }),
  ),
);
const chatStatuses = chatResults.map((r) => r.status).sort((a, b) => a - b);
record(
  'Chat rate limit: 5 allowed, 6th rejected with 429',
  chatStatuses.filter((s) => s === 201).length === 5 && chatStatuses.filter((s) => s === 429).length === 1,
  `statuses=[${chatStatuses.join(',')}]`,
);

// Use a separate fan account to test 422 moderation without colliding with the 10s rate-limit window
const modEmail = `qa-mod-${Date.now()}@example.com`;
const modSignup = await apiReq('/auth/signup', {
  method: 'POST',
  body: JSON.stringify({ name: 'Mod QA', email: modEmail, password }),
});
const chatBad = await apiReq(`/matches/${MATCH_ID}/chat`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${modSignup.body?.token}` },
  body: JSON.stringify({ text: 'I will kill you after this over' }),
});
record(
  'Chat moderation: abuse rejected with 422',
  chatBad.status === 422 && chatBad.body?.error?.code === 'MODERATION_REJECTED',
  `status=${chatBad.status}`,
);

// 6. Ask the Match grounding + refusal
const askFacts = await apiReq(`/matches/${MATCH_ID}/ask`, {
  method: 'POST',
  body: JSON.stringify({ question: 'Who is the top scorer?' }),
});
record(
  'Ask grounding: stats answered from DB facts (0 AI calls)',
  askFacts.status === 200 && askFacts.body?.source === 'deterministic',
  `source=${askFacts.body?.source}, answer="${askFacts.body?.answer}"`,
);

const askRefuse = await apiReq(`/matches/${MATCH_ID}/ask`, {
  method: 'POST',
  body: JSON.stringify({ question: 'Will it rain during this match?' }),
});
record(
  'Ask grounding: unsupported question refused',
  askRefuse.status === 200 &&
    askRefuse.body?.answer === "I don't have enough verified match data to answer that question.",
  `source=${askRefuse.body?.source}`,
);

// 7. 50 Simultaneous WebSocket Clients Live Load Test (Wait for 2 real simulator balls!)
const CLIENT_COUNT = 50;
const clients = await Promise.all(
  Array.from({ length: CLIENT_COUNT }, () => connectWs(null)),
);
const TARGET_BALLS = 2;
const gotBalls = await waitFor(
  () => clients.every((c) => c.balls.length >= TARGET_BALLS),
  20_000,
);

const referenceSeqs = clients[0].balls.slice(0, TARGET_BALLS).map((b) => b.seq);
let missedBalls = 0;
let duplicateBalls = 0;
const latencies = [];
let rawNegativeCount = 0;

for (const c of clients) {
  const seen = new Set();
  for (const r of c.ballReceipts) {
    if (seen.has(r.seq)) duplicateBalls += 1;
    seen.add(r.seq);
    if (typeof r.publishedAt === 'number') {
      const diff = r.receivedAt - r.publishedAt;
      if (diff < 0) rawNegativeCount += 1;
      latencies.push(Math.max(0, diff));
    }
  }
  for (const seq of referenceSeqs) {
    if (!seen.has(seq)) missedBalls += 1;
  }
}

latencies.sort((a, b) => a - b);
const p50 = percentile(latencies, 50);
const p95 = percentile(latencies, 95);
const p99 = percentile(latencies, 99);
const max = latencies.length > 0 ? latencies[latencies.length - 1] : -1;
const latencySummary =
  rawNegativeCount > 0
    ? `samples=${latencies.length}, missed=${missedBalls}, duplicates=${duplicateBalls}, latency=clock-skewed (${rawNegativeCount} negative cross-host deltas; use same-host for true one-way ms)`
    : `samples=${latencies.length}, p50=${p50}ms, p95=${p95}ms, p99=${p99}ms, max=${max}ms, missed=${missedBalls}, duplicates=${duplicateBalls}`;

record(
  `WS 50-client live load (${CLIENT_COUNT} clients x ${TARGET_BALLS} balls)`,
  gotBalls && missedBalls === 0 && duplicateBalls === 0 && (rawNegativeCount > 0 || p99 < 1000),
  latencySummary,
);

for (const c of clients) c.ws.close();

// 8. Reconnect Replay with since=
const replayCursor = referenceSeqs[0] - 1;
const replayClient = await connectWs(replayCursor);
const replayedOk = await waitFor(
  () => replayClient.others.some((m) => m.type === 'sync_complete') && replayClient.balls.length >= TARGET_BALLS,
  15_000,
);
const replaySeqs = replayClient.balls.map((b) => b.seq);
const replayUnique = new Set(replaySeqs).size === replaySeqs.length;
const replayOrdered = replaySeqs.every((s, i) => (i === 0 ? s === replayCursor + 1 : s === replaySeqs[i - 1] + 1));
record(
  'WS reconnect replay with since= (zero gaps, zero duplicates)',
  replayedOk && replayUnique && replayOrdered,
  `since=${replayCursor}, received=[${replaySeqs.join(',')}]`,
);
replayClient.ws.close();

// Summary
const passed = results.filter((r) => r.pass).length;
console.log(`\nQA SUMMARY: ${passed}/${results.length} passed.`);
if (passed !== results.length) {
  process.exit(1);
}
