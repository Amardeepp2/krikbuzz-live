# Krikbuzz Live

Production-quality real-time cricket match centre engineered to stay reliably online on free-tier hosting (2+ months continuous uptime).

> **Current status:** Stages 1–5 complete and verified (foundation, PostgreSQL schema, autonomous simulator, race-free WebSocket hub, predictions/leaderboard, fan chat, moderation, grounded AI, and free-tier survival safeguards). Stage 6 (full React UI) is next.

## Monorepo Structure
```
krikbuzz-live/
  client/          # React 19 + Vite + Tailwind CSS v4 frontend
  server/          # Express 5 + Prisma ORM + PostgreSQL backend + WebSocket hub
    prisma/        # Schema, committed SQL migrations, idempotent seed
    src/           # ai, config, controllers, jobs, middleware, repositories, routes, services, simulator, utils, validators, websocket
    tests/         # Vitest unit/contract & PostgreSQL integration tests (mocked AI)
  docs/            # ARCHITECTURE, API, DATABASE, SCALABILITY, AI_DESIGN
  .env.example     # Template for required environment variables
```

## Free-Tier Survival Limits & Safeguards

### 1. Daily AI Quotas (persisted in PostgreSQL `AiDailyUsage`)
Daily counters are stored in PostgreSQL (UTC `YYYY-MM-DD`) so **restarts never reset them**. Automated tests mock AI providers so real quota is never burned.

| Scope | Daily Limit | Env Variable | Behaviour When Exhausted |
| --- | --- | --- | --- |
| **Groq** (primary) | **100 req/day** | `AI_GROQ_DAILY_LIMIT` | Automatic failover to Gemini |
| **Gemini** (backup) | **20 req/day** | `AI_GEMINI_DAILY_LIMIT` | Graceful deterministic fallback |
| **Commentary** | **60 calls/day** | `AI_COMMENTARY_DAILY_LIMIT` | Deterministic single-ball commentary (`FALLBACK`) |
| **Ask the Match** | **20 calls/day** | `AI_ASK_DAILY_LIMIT` | Common stats always use DB (0 AI calls); others return safe refusal |
| **Moderation** | **20 calls/day** | `AI_MODERATION_DAILY_LIMIT` | Local deterministic abuse/spam checks remain active |

**Cost-saving AI design:**
- **Commentary batching:** Batches **10 balls per AI call** (`AI_COMMENTARY_BATCH_SIZE=10`), **only while WebSocket clients are connected**. Zero AI calls occur when no fans are watching, and broadcasts are never delayed.
- **Ask the Match:** All 10 common stats questions (`top scorer`, `current score`, `run rate`, `overs`, `wickets`, `previous over`, `last delivery`, `target`, `current batter`, `top bowler`) answer directly from cached/DB facts with **0 AI calls**.
- **Moderation:** Fast local deterministic checks run first. Only messages that pass local checks may call AI moderation.
- **Automatic failover:** On Groq `429`, timeout, error, or exhausted Groq cap, the server tries Gemini automatically. If both fail, the app falls back to deterministic commentary, local moderation, or safe refusal.

### 2. Storage Retention (500 MB Free-Tier DB Cap)
- A scheduled retention job (`server/src/jobs/retentionJob.js`) runs on startup and every 6 hours (`RETENTION_INTERVAL_MS`).
- Deletes historical `Ball` rows older than **7 days** (`BALL_RETENTION_DAYS=7`) from completed cycles (`AICommentary` cascades automatically). Active `currentCycle` balls and all user predictions/leaderboard points are preserved.
- Checks `pg_database_size(current_database())` against `DB_SIZE_LIMIT_MB=500` and reports storage status in `/api/health`.

### 3. Reduced Database Data Transfer
- `server/src/services/matchCache.js` caches the active match state and scoreboard in memory, updating post-commit on every ball. PostgreSQL stays the single source of truth: on restart or cache miss, state hydrates from DB and the simulator resumes from the last saved `seq`.

### 4. Free Monitoring (UptimeRobot + Stall Detection)
`GET /api/health` checks **both** PostgreSQL connectivity **and** whether the `LIVE` simulator's `lastSeq` is still advancing:
- Returns **`200 OK`** with `{ "status": "ok", "database": "connected", "storage": {...}, "simulator": { "stalled": false, "lastSeq": ... }, "aiQuota": {...} }`.
- Returns **`503 Service Unavailable`** if PostgreSQL disconnects **or** a `LIVE` simulator stalls for > 30s (`SIMULATOR_STALL_THRESHOLD_MS`). Intentionally paused matches stay `200 OK`.

**Free UptimeRobot setup:**
1. Create a free account at https://uptimerobot.com.
2. Add a new **HTTP(s) Monitor**:
   - URL: `https://<your-backend-host>/api/health`
   - Monitoring Interval: **5 minutes**
   - Keyword / Status: expect HTTP **200** (or Keyword check `"status":"ok"`).
3. Attach your email under **Alert Contacts** so you receive alerts immediately if the API drops, DB disconnects, or simulator `seq` freezes.

## Setup & Commands

### 1. Configure Environment Variables
Copy `.env.example` to `.env` in the repository root and set `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and optionally `GROQ_API_KEY` + `GEMINI_API_KEY`. Never commit `.env`.

### 2. Install, Migrate & Seed
```powershell
npm.cmd install
npm.cmd run db:generate
npm.cmd run db:migrate:deploy
npm.cmd run db:seed
```

### 3. Run Tests (uses separate `_test` database & mocked AI)
```powershell
npm.cmd test                  # Unit & contract tests (45 tests)
npm.cmd run test:integration  # Real PostgreSQL + WS + free-tier integration tests (20 tests)
```

### 4. Run Development Servers
```powershell
npm.cmd run dev:server        # Backend on http://localhost:3001 (WS on /ws)
npm.cmd run dev:client        # Frontend on http://localhost:5173
```

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [API Reference](docs/API.md)
- [Database Design](docs/DATABASE.md)
- [Scalability Design](docs/SCALABILITY.md)
- [AI Design & Quotas](docs/AI_DESIGN.md)
