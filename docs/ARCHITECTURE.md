# Krikbuzz Live — Architecture

## Overview
Krikbuzz Live is a monorepo containing:
- `client/`: React 19 + Vite + Tailwind CSS v4 frontend (foundation in Stage 1, full UI in Stage 6).
- `server/`: Node.js ES modules + Express 5 + Prisma ORM + PostgreSQL backend (foundation, schema, auth, health & match endpoints in Stage 1).

## Stage 1 Layering
```
HTTP Request
  -> Helmet, CORS, JSON body limit (100kb), Rate Limiter
  -> Route (express.Router)
  -> Validation Middleware (Zod — strips unknown fields)
  -> Auth / RBAC Middleware (JWT + live DB lookup)
  -> Controller (thin HTTP mapping)
  -> Service (business rules, error mapping, serialization)
  -> Repository (Prisma ORM — parameterized queries only)
  -> PostgreSQL
```

## Key Architectural Decisions
1. **Dependency-injected `createApp(overrides)`**: Production wires real Prisma repositories and PostgreSQL health checks; unit/contract tests can inject clean in-memory doubles without monkey-patching modules or embedding mock data in production.
2. **Database-authoritative role enforcement**: Public signup hardcodes `role: 'FAN'` in both Zod validation (stripping unknown fields) and the service layer. On protected routes, `authenticate` loads the user from the DB so revoked accounts or demoted roles take effect immediately.
3. **Full schema up front**: All core entities (`User`, `Match`, `Ball`, `Prediction`, `OverResult`, `ChatMessage`, `AICommentary`) are defined and migrated in Stage 1 to avoid destructive migrations in Stages 2–5.
4. **Monotonic sequence allocation**: `Match.lastSeq` is atomically incremented per delivery (`allocateNextSeq`) inside a transaction and never resets across demo match cycles.
5. **Express 5 + ES Modules**: Async handler rejections propagate cleanly to centralized error middleware; `req.validated` stores validated params/query/body cleanly without mutating Express 5's read-only `req.query` getter.

## Stage 2 & 3 Additions
- **Autonomous Cricket Simulator (`server/src/simulator/`):**
  - `scoring.js`: Pure cricket rules engine (`formatOvers`, `calculateRunRate`, `normalizeDeliveryOutcome`, `buildScoreboard`, `planNextDelivery`). Authoritative scoreboard reconstructed strictly from persisted `Ball` records.
  - `generator.js`: Weighted realistic T20 delivery distribution (injectable RNG for tests) + deterministic single-ball commentary.
  - `matchSimulator.js`: Decoupled `EventEmitter`-based loop with duplicate-timer guard, `inFlight` lock, graceful shutdown, and DB-persisted `LIVE`/`PAUSED` respect.
- **Atomic Ball Persistence (`server/src/repositories/ball.repository.js`):**
  - Uses `SELECT ... FOR UPDATE` row-level lock on `Match` inside `prisma.$transaction` to serialize `lastSeq` allocation, cycle/innings/over transitions, `Ball` insertion, and `OverResult` upsert.
  - Emits to WebSocket hub **only after** commit.
- **WebSocket Real-Time Engine (`server/src/websocket/`):**
  - `pubsub.js`: Adapter interface (in-process default, Redis-ready).
  - `protocol.js`: Canonical `"ball"`, `"sync_complete"`, and `"error"` message builders.
  - `wsHub.js`: Race-free 10-step catch-up (register room subscriber -> buffer live -> replay DB pages -> drain & deduplicate by `seq` -> switch to live), single JSON serialization per broadcast, per-match room isolation, heartbeat ping/pong, and 1 MB slow-consumer backpressure protection.

## Stage 4 & 5 Additions
- **Predictions & Leaderboard (`prediction.rules.js`, `prediction.repository.js`, `prediction.service.js`):**
  - Locking checks performed atomically inside `prisma.$transaction` with `Match` row lock (`FOR UPDATE`).
  - Unique DB constraint `(userId, matchId, cycleId, innings, over)` prevents concurrent duplicates (`409`).
  - Idempotent transactional over scoring locks `OverResult` (`FOR UPDATE`) and checks `scoredAt === null` so points can never be awarded twice.
  - Leaderboard uses a single grouped SQL query (zero N+1) and broadcasts via WebSocket after scoring.
- **Fan Chat & AI Layer (`server/src/ai/`, `server/src/jobs/commentaryWorker.js`, `chatRateLimit.middleware.js`):**
  - Sliding-window per-user chat limiter enforces 5 messages / 10 seconds (`429`).
  - Two-stage moderation runs before persistence/broadcast (`422`).
  - Async commentary worker runs independently of ball broadcast with RPM headroom reservation and deterministic fallback.
  - Ask the Match grounds every answer in PostgreSQL facts and blocks hallucinated numeric claims.

## Planned Stages
- Stage 6: Full responsive React match centre UI.
- Stage 7: Full QA and deployment.
