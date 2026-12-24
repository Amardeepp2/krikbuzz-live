# Krikbuzz Live — Architecture

## System Overview
Krikbuzz Live is a real-time cricket match centre built as a monorepo with a mobile-first React frontend (`client/`), a Node.js + Express + native WebSocket backend (`server/`), and PostgreSQL via Prisma ORM.

- **Frontend (Vercel):** React 19, Vite 6, Tailwind CSS v4, TanStack Query, Zustand, React Router — classic Test Cricket heritage aesthetic (flannel ivory, cherry red, pavilion green, brass).
- **Backend (Render):** Node.js ES modules, Express 5, `ws` WebSocket server, Zod validation, HS256 JWT + bcrypt auth, Prisma ORM.
- **Database (Supabase PostgreSQL):** Normalized relational schema with foreign keys, unique constraints, CHECK constraints, indexes, and transactional row-level locking.
- **AI Providers:** Groq (primary, `100` req/day) → Gemini (automatic failover, `20` req/day) with PostgreSQL-persisted daily quotas and deterministic fallbacks.

```text
React 19 + Vite SPA (Vercel)
  ├── REST + Bearer JWT (TanStack Query) ──► Express 5 API (Render)
  └── Native WebSocket (?matchId=&since=) ──► ws Hub (race-free room replay)
                                                 ▲
                                      Pub/Sub adapter (local / Redis-ready)
                                                 ▲
Autonomous Ball Simulator ──► PostgreSQL Transaction (SELECT ... FOR UPDATE)
  ├── Post-commit Match Cache (low egress)      ├── Ball (monotonic seq)
  ├── Async Batched AI Commentary (×10)         ├── OverResult (idempotent scoring)
  ├── Groq -> Gemini Failover + AiDailyUsage    ├── Prediction & Leaderboard
  ├── 7-Day Ball Retention + Size Guard         ├── ChatMessage (5/10s + mod)
  └── /api/health (DB + seq stall + AI quota)   └── User (FAN / ADMIN)
```

---

## Backend Request Flow
```text
HTTP Request
  -> Helmet, CORS allow-list, JSON body limit (100 KB), Rate Limiter
  -> Route (express.Router)
  -> Zod Validation Middleware (strips unknown fields; stores on req.validated)
  -> Auth / RBAC Middleware (HS256 JWT + live DB user/role lookup)
  -> Controller (thin HTTP mapping)
  -> Service (business rules, caching, error mapping, serialization)
  -> Repository (Prisma ORM — parameterized queries & transactions)
  -> PostgreSQL
```

---

## Core Subsystems

### 1. Autonomous Cricket Engine (`server/src/simulator/`)
- **`scoring.js`:** Pure cricket scoring rules (`formatOvers`, `calculateRunRate`, `normalizeDeliveryOutcome`, `buildScoreboard`, `planNextDelivery`). Overs use legal balls only; wides and no-balls do not increment legal-ball count; byes and leg-byes count as legal deliveries without charging bowler runs. Scoreboards are reconstructed strictly from persisted `Ball` records.
- **`generator.js`:** Weighted delivery distribution with injectable RNG for deterministic testing, plus factual single-ball fallback commentary.
- **`matchSimulator.js`:** Decoupled `EventEmitter` loop with duplicate-timer protection, `inFlight` lock, graceful shutdown, and DB-persisted `LIVE`/`PAUSED` respect. Continues autonomously without any connected clients.

### 2. Atomic Persistence, Caching & Retention
- **`ball.repository.js`:** Acquires a row-level lock (`SELECT ... FOR UPDATE`) on `Match` inside `prisma.$transaction` to serialize monotonic `lastSeq` allocation, cycle/innings/over transitions, `Ball` creation, and idempotent `OverResult` upsert. Sequence numbers never reset across cycle restarts or server crashes. Events emit **only after** commit.
- **`matchCache.js`:** Holds active match state and computed scoreboard in memory, updating strictly post-commit on every ball to minimize PostgreSQL read egress. PostgreSQL remains the authoritative source of truth on restart or cache miss.
- **`retentionJob.js`:** Runs on startup and every 6 hours to prune completed-cycle `Ball` rows older than `BALL_RETENTION_DAYS` (default `7` days; `AICommentary` cascades) while preserving active `currentCycle` balls and all prediction history/points. Monitors `pg_database_size` against the 500 MB free-tier cap.

### 3. Real-Time WebSocket Hub & Race-Free Replay (`server/src/websocket/`)
- **`pubsub.js`:** Adapter interface (`publish`, `subscribe`, `unsubscribe`, `close`). Defaults to an in-process emitter and can be swapped for Redis Pub/Sub across multiple server instances.
- **`protocol.js`:** Canonical builders for `ball`, `sync_complete`, and `error` messages.
- **`wsHub.js`:** Prevents the replay-to-live race on `/ws?matchId=demo&since=<seq>`:
  1. Validates `matchId` and optional `since` (closes malformed requests with `1008`).
  2. Registers the socket in the per-match subscriber room **before** querying PostgreSQL.
  3. Buffers live events arriving during catch-up.
  4. Replays persisted rows (`seq > since`, ascending, paginated by 500).
  5. Drains buffered live events in ascending order, deduplicating strictly by `seq`.
  6. Switches to `live` mode and emits `sync_complete`.
  - Serializes each ball event **once** per broadcast, isolates rooms per match, runs ping/pong heartbeat checks, and disconnects slow consumers exceeding `1 MB` buffered bytes (`1013`).
- **`client/src/hooks/useMatchSocket.js`:** Persists `lastSeq` in `localStorage`, deduplicates via a `processedSeqs` Set, recovers gaps via REST replay, reconnects with exponential backoff + jitter, and handles `online`/`offline` events.

### 4. Predictions & Leaderboard
- **`prediction.rules.js`:** Buckets `0-5`, `6-10`, `11+`; awards `10` pts exact, `3` pts adjacent, `0` pts non-adjacent.
- **`prediction.repository.js` / `prediction.service.js`:**
  - Prediction locking runs transactionally with a `Match` row lock (`FOR UPDATE`); rejects started/completed overs and duplicate predictions (`409` via DB unique constraint `(userId, matchId, cycleId, innings, over)`).
  - Over scoring locks `OverResult` (`FOR UPDATE`) and checks `scoredAt === null` so points can never be awarded twice.
  - Leaderboard uses a single grouped SQL query (zero N+1) and broadcasts live via WebSocket after each scored over.

### 5. Fan Chat & Grounded AI (`server/src/ai/`, `server/src/jobs/`)
- **Chat Rate Limiting (`chatRateLimit.middleware.js`):** Per-user rolling sliding window (`5 messages / 10s`, runs before moderation so spam bursts cannot exhaust AI quota).
- **Provider Failover & Quotas (`provider.js`, `rateLimiter.js`, `aiUsage.repository.js`):**
  - Primary **Groq** (`100` req/day) automatically fails over to **Gemini** (`20` req/day) on HTTP `429`, timeout, error, or cap exhaustion.
  - Daily limits are persisted in PostgreSQL (`AiDailyUsage`, keyed by UTC date + provider + feature) so restarts never reset counts.
  - Handles reasoning-model token budgets (`reasoning_effort: 'low'` / `thinkingBudget: 0` + minimum `256` output tokens).
- **Batched Commentary (`commentaryWorker.js`):** Immediately stores deterministic `FALLBACK` text so ball broadcasts are never delayed; batches `10` balls per AI call **only while WS clients are connected** (max `60/day`).
- **Two-Stage Moderation (`moderation.js`):** Fast local deterministic rules first (0 AI calls on abuse/threats/spam, HTTP `422` before persistence/broadcast); optional LLM check only for passing messages (max `20/day`).
- **Grounded Match Statistician (`askMatch.js`):** Handles greetings warmly (0 AI calls), resolves common stats intents deterministically from cached/DB facts (0 AI calls), routes broader match/player questions to grounded AI (max `20/day`) with full `battingCard` + `bowlingCard` facts and strict numeric-claim validation (`validateNumericClaims`), and refuses off-topic/speculative/invented-number replies.

### 6. Observability & Free-Tier Reliability
- **`GET /api/health`:** Reports PostgreSQL connectivity, database size vs. `500 MB`, daily AI usage counts, and simulator progression (`lastSeq`). Returns HTTP **`503`** if PostgreSQL disconnects **or** a `LIVE` simulator stalls past `SIMULATOR_STALL_THRESHOLD_MS` (`30s`), enabling UptimeRobot email alerts while keeping Render awake and Supabase active.

---

## Data Model (PostgreSQL via Prisma ORM)

All entities are normalized with foreign-key cascading, unique constraints, CHECK constraints, and query-specific indexes (`server/prisma/schema.prisma`):

```text
User 1──* Prediction *──1 Match 1──* Ball 1──? AICommentary
  │                         │
  └───* ChatMessage *───────┘
                            └───* OverResult

AiDailyUsage  (standalone UTC daily quota ledger)
```

| Entity | Key Columns | Constraints & Indexes |
| --- | --- | --- |
| `User` | `id`, `name`, `email`, `passwordHash`, `role` (`FAN`\|`ADMIN`), `createdAt`, `updatedAt` | Unique `email`; indexes `(role)`, `(createdAt)` |
| `Match` | `id` (`"demo"`), `name`, `format`, `teamA`, `teamB`, `totalOvers`, `status` (`LIVE`\|`PAUSED`\|`COMPLETED`), `currentCycle`, `currentInnings`, `currentOver`, `lastSeq` | CHECKs on `currentCycle >= 1`, `currentInnings IN (1,2)`, `lastSeq >= 0`, `totalOvers >= 1` |
| `Ball` | `id`, `matchId`, `seq`, `cycleId`, `innings`, `over`, `ball`, `batter`, `nonStriker`, `bowler`, `batsmanRuns`, `extras`, `totalRuns`, `extraType`, `isLegal`, `wicket`, `wicketType`, `dismissedBatter`, `commentary`, `createdAt` | Unique `(matchId, seq)`; indexes `(matchId, seq)`, `(matchId, cycleId, innings, over)` |
| `Prediction` | `id`, `userId`, `matchId`, `cycleId`, `innings`, `over`, `bucket`, `points`, `status` (`PENDING`\|`SCORED`), `createdAt`, `scoredAt` | Unique `(userId, matchId, cycleId, innings, over)`; CHECK `bucket IN ('0-5','6-10','11+')`, `points IN (0,3,10)`; leaderboard index `(matchId, status, userId)` |
| `OverResult` | `id`, `matchId`, `cycleId`, `innings`, `over`, `totalRuns`, `completedAt`, `scoredAt` | Unique `(matchId, cycleId, innings, over)` — `scoredAt` guarantees idempotent scoring |
| `ChatMessage` | `id`, `matchId`, `userId`, `text`, `moderationStatus` (`APPROVED`\|`FLAGGED`\|`REJECTED`), `createdAt` | Pagination index `(matchId, createdAt, id)`, `(userId, createdAt)` |
| `AICommentary` | `id`, `ballId`, `text`, `status` (`PENDING`\|`GENERATED`\|`FALLBACK`\|`FAILED`), `createdAt` | Unique `ballId` prevents duplicate generation; cascades on 7-day ball prune |
| `AiDailyUsage` | `id`, `day` (UTC `YYYY-MM-DD`), `provider` (`groq`\|`gemini`), `feature` (`commentary`\|`ask`\|`moderation`), `count`, `updatedAt` | Unique `(day, provider, feature)`; CHECK `count >= 0` |

---

## Key Design Decisions & Trade-Offs

| Decision | Why We Chose It | Trade-Off / Limitation |
| --- | --- | --- |
| **PostgreSQL `SELECT ... FOR UPDATE` for `seq` & scoring** | Eliminates sequence gaps, duplicate cycle transitions, and double-scored overs under concurrency with zero extra infrastructure | Serializes writes per match (fine for 1 ball every 2.5s; at huge multi-match scale, shard by `matchId`) |
| **In-memory `matchCache` updated post-commit** | Slashes database read egress on free-tier Supabase/Neon while keeping PostgreSQL authoritative on restart | Cache is per-process; multi-replica deployments must replace it with Redis |
| **In-process `createLocalPubSub()` behind adapter interface** | Zero extra cost/latency on a single Render instance; clean drop-in seam for Redis Pub/Sub | Does not fan out across multiple backend replicas until swapped for Redis |
| **Native `ws` server instead of Socket.IO** | Matches exact `/ws?matchId=demo&since=` contract, minimal payload overhead, simple race-free catch-up control | No built-in Socket.IO fallback transports or automatic room clustering |
| **Batched AI commentary (10 balls, connected clients only)** | Stays within free-tier quotas (Groq `100/day`, Gemini `20/day`) for 2+ months without delaying live broadcasts | Individual balls initially receive deterministic fallback text before batch upgrade |
| **Chat rate limit (`5/10s`) runs before moderation** | Stops abusive spam bursts from exhausting LLM moderation quota or saturating the API | A blocked `422` message consumes 1 of the user's 5 attempts in that 10s window |
| **Strict intent + numeric-claim guard in Ask the Match** | Prevents fabricated statistics, protects `20/day` quota, and handles common queries with 0 AI calls | Creative off-topic questions are deliberately declined rather than answered speculatively |
| **7-day ball retention (active cycle preserved)** | Keeps Supabase well under the `500 MB` free-tier limit (currently `~12 MB`) without affecting leaderboard points | Deep ball-by-ball replay older than 7 days is pruned |
| **Dependency-injected `createApp(overrides)`** | Keeps production strictly backed by Prisma/PostgreSQL while allowing fast, isolated unit/contract tests | Slight wiring boilerplate in `app.js` |
| **Database-authoritative auth & RBAC** | Public signup forces `FAN`; protected routes verify user/role in PostgreSQL so demotions/deletions apply immediately | One indexed primary-key lookup per authenticated HTTP request |

---

## Required Endpoints & Tools

Exact paths kept across client, server, QA scripts, and docs:
- `GET /api/health`
- `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`
- `GET /api/matches`, `GET /api/matches/:id`, `GET /api/matches/:id/scoreboard`, `GET /api/matches/:id/balls?since=&limit=`
- `POST /api/matches/:id/simulate` (admin only)
- `POST /api/matches/:id/predictions`, `GET /api/matches/:id/predictions/me`, `GET /api/matches/:id/leaderboard`
- `GET /api/matches/:id/chat`, `POST /api/matches/:id/chat`
- `POST /api/matches/:id/ask`
- `ws://<host>/ws?matchId=demo&since=`

---

## Scaling to 100,000 Concurrent Fans
See [docs/SCALABILITY.md](docs/SCALABILITY.md) for the full bottleneck analysis (single-process socket fan-out, reconnect thundering herd, in-memory state divergence, free-tier AI limits, duplicate simulators) and target architecture (L7 WS gateway pool, Redis Pub/Sub + hot replay ring buffer, PgBouncer + read replicas, distributed rate limiter, singleton simulator leader lock, async AI worker queue).

## Related Documentation
- [README.md](README.md) — Setup, environment variables, commands & live links
- [docs/API.md](docs/API.md) — REST & WebSocket contract reference
- [docs/DATABASE.md](docs/DATABASE.md) — Schema entities, constraints & retention
- [docs/AI_DESIGN.md](docs/AI_DESIGN.md) — Failover, quotas & grounding rules
- [docs/SCALABILITY.md](docs/SCALABILITY.md) — 100k concurrent fan scaling plan
