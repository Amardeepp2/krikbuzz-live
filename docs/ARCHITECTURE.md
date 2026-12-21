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

## Planned Stages
- Stage 2: Autonomous cricket simulator & scoring (`server/src/simulator/`).
- Stage 3: Native WebSocket hub with race-free replay (`server/src/websocket/`).
- Stage 4: Over predictions, transactional scoring & leaderboard.
- Stage 5: Fan chat moderation, AI commentary & grounded Ask the Match (`server/src/ai/`, `server/src/jobs/`).
- Stage 6: Full responsive React match centre UI.
- Stage 7: Full QA, 50-client WS load test, and deployment.
