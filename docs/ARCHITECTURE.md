# Krikbuzz Live — Architecture

## System Overview
Krikbuzz Live is a full-stack monorepo comprising:
- `client/`: Mobile-first React 19 + Vite + Tailwind CSS v4 application with a Test Cricket editorial aesthetic.
- `server/`: Node.js ES modules + Express 5 + Prisma ORM + PostgreSQL + native WebSocket (`ws`) backend.

## Request & Data Flow
```text
HTTP Request
  -> Helmet, CORS, JSON body limit (100kb), Rate Limiter
  -> Route (express.Router)
  -> Validation Middleware (Zod — strips unknown fields)
  -> Auth / RBAC Middleware (HS256 JWT + live DB lookup)
  -> Controller (thin HTTP mapping)
  -> Service (business rules, caching, error mapping, serialization)
  -> Repository (Prisma ORM — parameterized queries & transactions)
  -> PostgreSQL
```

## Core Subsystems

### 1. Autonomous Cricket Engine (`server/src/simulator/`)
- `scoring.js`: Pure cricket rules engine (`formatOvers`, `calculateRunRate`, `normalizeDeliveryOutcome`, `buildScoreboard`, `planNextDelivery`). Authoritative scoreboards are reconstructed strictly from persisted `Ball` records.
- `generator.js`: Weighted delivery distribution (injectable RNG for deterministic tests) and single-ball factual commentary fallback.
- `matchSimulator.js`: Decoupled `EventEmitter` loop with duplicate-timer guard, `inFlight` lock, graceful shutdown, and persisted `LIVE`/`PAUSED` state.

### 2. Atomic Persistence & Low-Egress Caching
- `ball.repository.js`: Row-locks `Match` (`SELECT ... FOR UPDATE`) inside `prisma.$transaction` to serialize monotonic `lastSeq` allocation, cycle/innings/over transitions, `Ball` insertion, and idempotent `OverResult` upsert. Events emit **only after** commit.
- `matchCache.js`: Caches active match state & computed scoreboard in memory, updating strictly post-commit to minimize PostgreSQL read egress. PostgreSQL remains authoritative on restart/miss.
- `retentionJob.js`: Prunes completed-cycle `Ball` rows older than `BALL_RETENTION_DAYS` (default 7 days) and monitors `pg_database_size` against the 500 MB free-tier cap.

### 3. Real-Time WebSocket Engine (`server/src/websocket/`)
- `pubsub.js`: Pluggable pub/sub adapter interface (in-process default; swap-in Redis Pub/Sub for multi-instance fan-out).
- `protocol.js`: Canonical builders for `ball`, `sync_complete`, and `error` messages.
- `wsHub.js`: Race-free catch-up (register subscriber in match room before DB query → buffer live events → replay paginated DB rows `seq > since` → drain & deduplicate by `seq` → switch to live), single JSON serialization per broadcast, per-match room isolation, ping/pong heartbeat, and 1 MB slow-client backpressure eviction.

### 4. Predictions, Chat & Grounded AI
- `prediction.repository.js` / `prediction.service.js`: Transactional locking on `Match`, unique `(userId, matchId, cycleId, innings, over)` constraint (`409` on duplicates/late submissions), idempotent `OverResult` scoring (`FOR UPDATE` + `scoredAt` guard), single-query leaderboard aggregation, and WS `leaderboard` broadcast.
- `chatRateLimit.middleware.js`: Per-user rolling sliding window (`5 messages / 10s`, runs before moderation so spam cannot exhaust AI quota).
- `ai/provider.js` & `ai/rateLimiter.js`: Groq (100/day primary) → Gemini (20/day failover) adapter with reasoning-token headroom, hard `AbortSignal.timeout`, RPM throttling, HTTP `429` cooldown, and PostgreSQL-persisted daily quotas (`AiDailyUsage`).
- `jobs/commentaryWorker.js`: Immediately stores deterministic `FALLBACK` commentary; batches 10 deliveries per AI call **only while WS clients are connected**.
- `ai/moderation.js`: Local deterministic abuse/threat/spam checks first; optional LLM layer only for passing messages.
- `ai/askMatch.js`: Resolves common stats questions deterministically from verified DB/cached facts (0 AI calls); routes broader match questions through grounded AI with strict numeric-claim validation (`validateNumericClaims`).

## Key Design Principles
1. **Dependency-injected `createApp(overrides)`**: Production wires real Prisma repositories and PostgreSQL health checks; unit/contract tests inject test doubles cleanly with zero mock data in production code.
2. **Database-authoritative auth & RBAC**: Public signup strips unknown fields and hardcodes `role: 'FAN'`. Protected routes re-read the user from the DB so role changes or revoked accounts apply immediately.
3. **Express 5 + ES Modules**: Async rejections propagate directly to centralized error middleware; validated payloads live on `req.validated`.
