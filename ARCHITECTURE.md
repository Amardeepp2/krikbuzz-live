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

## Key Design Decisions
1. **Dependency-injected `createApp(overrides)`:** Production wires real Prisma repositories and PostgreSQL health checks; unit/contract tests inject test doubles cleanly with zero mock data in production code.
2. **Database-authoritative auth & RBAC:** Public signup strips unknown fields and hardcodes `role: 'FAN'`. Protected routes re-verify the user from PostgreSQL so role changes or account removals take effect immediately.
3. **Express 5 + ES Modules:** Async errors propagate natively to centralized error middleware; Zod-validated inputs are stored on `req.validated`.
4. **PostgreSQL as Single Source of Truth:** Neither the in-memory `matchCache` nor the client state is authoritative; restarting any service resumes cleanly from persisted rows.

---

## Scaling to 100,000 Concurrent Fans
See [docs/SCALABILITY.md](docs/SCALABILITY.md) for the full bottleneck analysis (single-process socket fan-out, reconnect thundering herd, in-memory state divergence, free-tier AI limits, duplicate simulators) and target architecture (L7 WS gateway pool, Redis Pub/Sub + hot replay ring buffer, PgBouncer + read replicas, distributed rate limiter, singleton simulator leader lock, async AI worker queue).

## Related Documentation
- [README.md](README.md) — Setup, environment variables, commands & live links
- [docs/API.md](docs/API.md) — REST & WebSocket contract reference
- [docs/DATABASE.md](docs/DATABASE.md) — Schema entities, constraints & retention
- [docs/AI_DESIGN.md](docs/AI_DESIGN.md) — Failover, quotas & grounding rules
- [docs/SCALABILITY.md](docs/SCALABILITY.md) — 100k concurrent fan scaling plan
