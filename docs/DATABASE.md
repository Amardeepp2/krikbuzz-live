# Krikbuzz Live — Database Design

Database: **PostgreSQL** via **Prisma ORM** (`server/prisma/schema.prisma`).

## Entities & Constraints

| Model | Purpose | Key Constraints & Indexes |
| --- | --- | --- |
| `User` | Fan and Admin accounts | Unique `email`; indexes on `role`, `createdAt` |
| `Match` | Match metadata & live cursor (`demo`) | `lastSeq` monotonic counter; checks on `currentCycle >= 1`, `currentInnings IN (1,2)`, `totalOvers >= 1` |
| `Ball` | Immutable persisted deliveries | Unique `(matchId, seq)`; indexes `(matchId, seq)`, `(matchId, cycleId, innings, over)` |
| `Prediction` | User over-run bucket predictions | Unique `(userId, matchId, cycleId, innings, over)`; CHECK `bucket IN ('0-5','6-10','11+')` & `points IN (0,3,10)`; leaderboard index |
| `OverResult` | Authoritative completed over totals | Unique `(matchId, cycleId, innings, over)` |
| `ChatMessage` | Moderated fan chat messages | Indexes `(matchId, createdAt, id)` for pagination, `(userId, createdAt)` |
| `AICommentary` | Async ball commentary records | Unique `ballId` prevents duplicate generation; cascades on ball retention delete |
| `AiDailyUsage` | Persistent UTC daily AI quota counters | Unique `(day, provider, feature)`; CHECK `count >= 0`, `provider IN ('groq','gemini')`, `feature IN ('commentary','ask','moderation')` |

## Retention Policy (Free-Tier 500 MB Guard)
Historical `Ball` rows from completed cycles older than `BALL_RETENTION_DAYS` (default `7`) are pruned automatically on startup and every 6 hours. Active `currentCycle` balls and all user `Prediction` history/points are preserved. Old `AiDailyUsage` rows (>30 days) are pruned alongside ball cleanup.

## Sequence Number Strategy
`Match.lastSeq` starts at `0` and is incremented atomically inside the ball persistence transaction via `matchRepository.allocateNextSeq(matchId, tx)`. It **never** resets when `currentCycle` restarts.

## Over Numbering Convention
- `Match.currentOver = 0` before the first ball of a match cycle.
- Once over 1 begins, `over` on `Ball` and `Prediction` is `1`-indexed (`1..totalOvers`).

## Migrations & Seeding
```powershell
npm run db:generate        # Generate Prisma Client
npm run db:migrate:deploy  # Apply committed migrations (production/fresh DB)
npm run db:migrate         # Create/apply migrations during development
npm run db:seed            # Idempotently seed demo match and env-configured admin
```
