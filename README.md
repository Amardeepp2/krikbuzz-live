# Krikbuzz Live

Production-quality real-time cricket match centre with autonomous ball simulation, race-free WebSocket replay, over predictions, live Honour Board, moderated fan chat, grounded AI Q&A, and free-tier operational safeguards.

## Live Demo
- **Web App (Vercel):** https://krikbuzz-live-ivory.vercel.app/
- **Live Match Centre:** https://krikbuzz-live-ivory.vercel.app/match/demo
- **API Health (Render):** https://krikbuzz-live-5gi2.onrender.com/api/health
- **WebSocket:** `wss://krikbuzz-live-5gi2.onrender.com/ws?matchId=demo`

---

## Architecture Overview

```text
React 19 + Vite + Tailwind CSS v4 (client/)
  ├── HTTP (TanStack Query + Bearer JWT) ──► Express 5 API (server/)
  └── Native WebSocket (?matchId=&since=) ──► ws Hub (race-free room replay)
                                                 ▲
                                      pub/sub adapter (local / Redis-ready)
                                                 ▲
Autonomous Ball Simulator ──► PostgreSQL Transaction (SELECT FOR UPDATE)
  ├── Post-commit Match Cache (low egress)      ├── Ball (monotonic seq)
  ├── Async Batched AI Commentary Worker        ├── OverResult (idempotent scoring)
  ├── Groq (100/day) -> Gemini (20/day)         ├── Prediction & Leaderboard
  ├── 7-Day Ball Retention & Size Guard         ├── ChatMessage (5/10s + mod)
  └── /api/health (DB + stall + AI quota)       └── AiDailyUsage (persistent)
```

---

## Monorepo Structure

```text
krikbuzz-live/
  client/              # Mobile-first React 19 + Vite + Tailwind CSS v4 SPA
    src/
      components/      # ScoreboardCard, ScorecardPanel, BallFeed, PredictionPanel, LeaderboardPanel, ChatPanel, AskMatchPanel, shared UI
      hooks/           # useMatchSocket (since= replay, dedup, backoff+jitter, online/offline)
      layouts/         # AppLayout (responsive top bar + mobile bottom nav + skip link)
      pages/           # LandingPage, AuthPage, MatchCentrePage, LeaderboardPage, ProfilePage, AdminPage
      services/        # config.js, api.js, endpoints.js
      store/           # authStore.js, toastStore.js
    vercel.json        # SPA rewrite configuration for Vercel
  server/              # Express 5 + ES modules + Prisma ORM + ws
    prisma/            # schema.prisma, committed migrations, idempotent seed.js
    scripts/           # ensure-test-db.js, qa-live.mjs, qa-restart-no-ai.mjs
    src/               # ai, config, controllers, jobs, middleware, repositories, routes, services, simulator, utils, validators, websocket
    tests/             # Vitest unit/contract + real PostgreSQL integration tests
  docs/                # ARCHITECTURE, API, DATABASE, SCALABILITY, AI_DESIGN
  render.yaml          # Render free-tier backend blueprint
  .env.example         # Environment variable template (no real secrets)
```

---

## Local Setup

### 1. Prerequisites
- Node.js **>= 20** (tested on v22.14.0)
- PostgreSQL database (local PostgreSQL or free Neon/Supabase)

### 2. Configure Environment Variables
Copy `.env.example` to `.env` in the repository root and fill in real values (**never commit `.env`**):

```powershell
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"  # Use for JWT_SECRET
```

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | — | PostgreSQL connection string |
| `TEST_DATABASE_URL` | No | `<db>_test` | Separate database for integration tests (auto-derived if blank) |
| `JWT_SECRET` | Yes | — | Strong random string (`>= 32` chars) |
| `JWT_EXPIRES_IN` | No | `24h` | JWT expiry |
| `CORS_ORIGIN` | Yes | `http://localhost:5173` | Comma-separated allowed frontend origins |
| `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Seed | — | Admin account seeded by `db:seed` |
| `DEMO_MATCH_ID` | No | `demo` | Demo match identifier |
| `SIMULATOR_INTERVAL_MS` | No | `2500` | Autonomous delivery interval (`<= 3000` ms) |
| `SIMULATOR_STALL_THRESHOLD_MS` | No | `30000` | `/api/health` returns `503` if live `seq` stalls longer than this |
| `BALL_RETENTION_DAYS` | No | `7` | Prune completed-cycle balls older than N days |
| `DB_SIZE_LIMIT_MB` | No | `500` | Free-tier DB size alert threshold |
| `AI_PROVIDER` | No | `groq` | Preferred primary AI provider (`groq`, `gemini`, or `none`) |
| `GROQ_API_KEY` / `GROQ_MODEL` | No | `openai/gpt-oss-20b` | Primary AI key & model |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | No | `gemini-2.5-flash` | Backup/failover AI key & model |
| `AI_GROQ_DAILY_LIMIT` | No | `100` | Persistent daily Groq cap |
| `AI_GEMINI_DAILY_LIMIT` | No | `20` | Persistent daily Gemini cap |
| `AI_COMMENTARY_DAILY_LIMIT` | No | `60` | Daily batched commentary cap |
| `AI_ASK_DAILY_LIMIT` | No | `20` | Daily open Ask-the-Match AI cap |
| `AI_MODERATION_DAILY_LIMIT` | No | `20` | Daily LLM moderation cap |
| `AI_COMMENTARY_BATCH_SIZE` | No | `10` | Balls grouped per commentary AI call |
| `AI_MAX_RPM` / `AI_TIMEOUT_MS` / `AI_COOLDOWN_MS` | No | `8` / `4000` / `30000` | RPM throttle, request timeout, and 429 cooldown |
| `VITE_API_URL` | Frontend | `http://localhost:3001/api` | Backend REST base URL |
| `VITE_WS_URL` | Frontend | `ws://localhost:3001/ws` | Backend WebSocket URL |

### 3. Install, Migrate & Seed
```powershell
npm.cmd install
npm.cmd run db:generate
npm.cmd run db:migrate:deploy
npm.cmd run db:seed
```
*(If Prisma CLI needs `DATABASE_URL` in your shell when run via workspaces, export it first from `.env`.)*

### 4. Run Development Servers
```powershell
npm.cmd run dev:server   # API + simulator + WebSocket on http://localhost:3001
npm.cmd run dev:client   # React SPA on http://localhost:5173
```

---

## WebSocket Protocol & Race-Free Replay

Endpoint: `ws://<host>/ws?matchId=demo&since=<lastSeq>`

### Message Types (Server → Client)
- **`ball`** (mandatory live delivery, stamped with `publishedAt` ms):
  `{ type: "ball", seq, matchId, cycleId, innings, over, ball, batter, nonStriker, bowler, runs, batsmanRuns, extras, totalRuns, extraType, isLegal, wicket, wicketType, commentary, publishedAt }`
- **`sync_complete`**: `{ type: "sync_complete", matchId, lastSeq, replayed }`
- **`commentary`**: `{ type: "commentary", matchId, ballId, seq, text, status: "generated"|"fallback" }`
- **`chat`**: `{ type: "chat", matchId, message: { id, userId, userName, text, createdAt } }`
- **`leaderboard`**: `{ type: "leaderboard", matchId, scoredOver, leaderboard }`
- **`error`**: `{ type: "error", code, message }` (malformed params close with `1008`)

### How the Replay-to-Live Race Is Prevented
1. Register the socket in the per-match subscriber room **immediately before** querying PostgreSQL.
2. Put the subscriber in `catching_up` mode and buffer any incoming live events.
3. Query PostgreSQL for all balls with `seq > since`, ordered ascending (paginated in batches of 500).
4. Send historical balls in ascending order, updating `lastSentSeq`.
5. Drain buffered live events in ascending order, skipping any `seq <= lastSentSeq`.
6. Transition to `live` mode and send `sync_complete`.
7. On the client (`useMatchSocket.js`), persist `lastSeq` in `localStorage`, deduplicate with a `processedSeqs` Set, detect gaps via REST replay recovery, and reconnect with exponential backoff + jitter.

---

## AI Limits, Failover & Trade-Offs (Free-Tier Design)

Daily usage is persisted in PostgreSQL (`AiDailyUsage`, keyed by UTC date + provider + feature) so **restarts never reset limits**.

| Budget | Cap / Day | Design & Trade-Off |
| --- | --- | --- |
| **Groq** (primary) | `100` | Fast low-latency inference; fails over automatically to Gemini on `429`, timeout, error, or cap |
| **Gemini** (backup) | `20` | Preserves availability after Groq runs out; both failing triggers deterministic fallback |
| **Commentary** | `60` | Batches **10 balls per call**, **only while WS clients are connected**; instant `FALLBACK` text saved immediately so broadcasts are never delayed |
| **Ask the Match** | `20` | All 10 common stats intents answer from cached/DB facts (**0 AI calls**); open match questions use AI with numeric-claim validation; unsupported/exhausted questions return exact refusal |
| **Moderation** | `20` | Local deterministic rules run first (**0 AI calls** on clear abuse/spam, HTTP `422`); passing messages may call AI; quota exhaustion falls back to local verdict |

**Trade-off:** Reasoning models (e.g., `openai/gpt-oss-120b`, `gemini-4-hydrogen`) consume internal thinking tokens; `provider.js` sets `reasoning_effort: 'low'` / `thinkingBudget: 0` and minimum `256` output tokens (`700` for 10-ball batches) to guarantee visible completions.

**Monitoring (`GET /api/health` + UptimeRobot):**
Configure a free 5-minute HTTP(s) monitor on `https://<backend>/api/health` with email alerts. The endpoint returns **`503`** if PostgreSQL disconnects **or** a `LIVE` simulator's `lastSeq` stops increasing for > 30s (`stalled: true`), while intentionally `PAUSED` matches remain **`200`**.

---

## What Breaks First at 100,000 Concurrent Fans?

Full analysis in [docs/SCALABILITY.md](docs/SCALABILITY.md):
1. **Single-process socket count & synchronous fan-out** (~5k–20k sockets exhaust FDs, RAM, and event-loop time).
2. **Reconnect thundering herd** hitting PostgreSQL simultaneously on deploys/network blips.
3. **In-memory single-instance state** (`matchCache`, `localPubSub`, per-user chat limiter) diverging across replicas.
4. **Free-tier AI quotas** exhausting quickly under high fan traffic.
5. **Duplicate simulators** if scaling API replicas without a singleton leader lock.

Fix path: stateless WS gateways behind an L7 load balancer + Redis Pub/Sub adapter + Redis recent-ball replay cache + PgBouncer & read replicas + distributed rate limiter + singleton simulator worker + async AI queue.

---

## Running Tests & QA

```powershell
# Single command: unit + contract + real PostgreSQL integration tests (separate _test DB)
npm.cmd run test:all

# Live QA suite (contract tests, 422 mod, 429 rate limit, 50-WS load, since= replay)
npm.cmd run qa:live -- --url http://localhost:3001

# Isolated backend restart + NO-AI-keys resilience test (against _test DB)
npm.cmd run qa:restart

# Production frontend build
npm.cmd run build
```

---

## Test Logins

No passwords or secrets are hardcoded in the repository.

- **Fan account (self-service):** Register any account at `/signup` or `POST /api/auth/signup` (always creates `role: "fan"` — client-supplied roles are ignored).
- **Admin account (env-seeded):** Created idempotently by `npm.cmd run db:seed` using `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` from your local `.env` / Render environment variables. Never commit credentials.

---

## Required Endpoints & Tools (Exact Names)

| Endpoint / Protocol | Auth | Purpose |
| --- | --- | --- |
| `GET /api/health` | Public | DB connectivity, `dbSizeMb`, daily `aiQuota`, and simulator `lastSeq` stall detection (`503` if DB down or live simulator stalled) |
| `POST /api/auth/signup` | Public | Create `fan` account, returns `{ token, user }` |
| `POST /api/auth/login` | Public | Authenticate user, returns `{ token, user }` |
| `GET /api/auth/me` | Bearer | Verify JWT & return live DB user |
| `GET /api/matches` | Public | List matches |
| `GET /api/matches/:id` | Public | Match metadata + `totalBalls` + `latestBall` |
| `GET /api/matches/:id/scoreboard` | Public | Authoritative cached/DB scoreboard |
| `GET /api/matches/:id/balls?since=&limit=` | Public | Ordered replay of balls with `seq > since` |
| `POST /api/matches/:id/simulate` | Admin | Start / pause / resume simulator (`{ action }`) |
| `POST /api/matches/:id/predictions` | Bearer | Submit locked over prediction (`0-5`, `6-10`, `11+`) |
| `GET /api/matches/:id/predictions/me` | Bearer | User standing & prediction history |
| `GET /api/matches/:id/leaderboard` | Public | Honour Board rankings (also pushed via WS) |
| `GET /api/matches/:id/chat` | Public | Paginated approved chat history |
| `POST /api/matches/:id/chat` | Bearer | Post message (`429` after 5/10s, `422` on moderation reject) |
| `POST /api/matches/:id/ask` | Public | Grounded Ask the Match assistant |
| `ws://<host>/ws?matchId=demo&since=` | Public | Live `ball`, `sync_complete`, `commentary`, `chat`, `leaderboard` stream |

**Stack & tools:** React 19, Vite 6, Tailwind CSS v4, React Router, TanStack Query, Zustand, Lucide React, Node.js (ES modules), Express 5, `ws`, Prisma ORM, PostgreSQL (Supabase), Zod, bcrypt, jsonwebtoken, Helmet, Vitest, Supertest, Groq API, Gemini API, Vercel, Render, UptimeRobot.

---

## Feature Status

| Feature | Status | Notes |
| --- | --- | --- |
| Auth (`signup`, `login`, `me`, RBAC) | **Implemented & Verified** | Unit + DB integration + live Render QA |
| Autonomous ball simulator & legal-ball scoring | **Implemented & Verified** | Runs every `2500ms`; monotonic `lastSeq` never resets |
| Persistent match cache & 7-day retention | **Implemented & Verified** | `matchCache.js` + `retentionJob.js` (`500 MB` guard) |
| WebSocket hub & race-free `since=` replay | **Implemented & Verified** | 50 simultaneous clients (`0` missed, `0` duplicates) |
| Predictions, locking, idempotent scoring & leaderboard | **Implemented & Verified** | Concurrency & double-scoring tests passed |
| Fan chat, 5/10s rate limit & two-layer moderation | **Implemented & Verified** | `422` rejects without persisting/broadcasting; `429` on 6th |
| Async batched AI commentary (×10, clients connected) | **Implemented & Verified** | Immediate `FALLBACK` row; live Groq `200` |
| Grounded Ask the Match (DB fast-path + AI fallback) | **Implemented & Verified** | Greetings, 12 stats intents (0 AI calls), numeric guard, off-topic refusal |
| Crash/restart recovery & AI-keys-removed resilience | **Implemented & Verified** | `qa-restart-no-ai.mjs` (`seq 1..6` contiguous) |
| Mobile-first Test Cricket React UI (all pages) | **Implemented & Live** | Vercel SPA routing (`client/vercel.json`) verified `200` |
| UptimeRobot monitor email alert | **Manual Setup Pending** | Configure 5-min HTTP check on `/api/health` |
| Bonus features (PWA, Web Push, voice, AI innings summary) | **Not Started** | Deferred until after core evaluation |

---

## AI Usage Log

Daily quotas are persisted in PostgreSQL (`AiDailyUsage`) keyed by UTC date + provider + feature. Recorded live observations (keys never printed):

| Date (UTC) | Environment | Provider / Feature | Result | Recorded Usage |
| --- | --- | --- | --- | --- |
| `2026-12-21` | Local smoke test | Groq `openai/gpt-oss-120b` (`commentary`, `moderation`) | HTTP `200` (`930ms`, `586ms`) after reasoning-token fix | `groq: 4/100` |
| `2026-12-21` | Local smoke test | Gemini `gemini-4-hydrogen` (`diagnostic`, `ask`) | Diagnostic HTTP `200`; `ask` hit transient `503` (fallback used) | `gemini: 3/20` |
| `2026-12-22` | Render production | Live traffic snapshot (`GET /api/health`) | `groq` primary active (`commentary: 22`, `moderation: 11`, `ask: 0`) | `groq: 33/100`, `gemini: 0/20` |
| `2026-12-22` | Render production | Live `POST /api/matches/demo/ask` (`"Summarize the match so far"`) | HTTP `200`, `source: "llm_verified"` | `ask: 1/20` |

*Automated test suites (`npm.cmd run test:all`) always use mocked AI providers so **0 real quota** is consumed.*

---

## Deployment (Free-Tier Stack)

- **Database:** Supabase PostgreSQL (`DATABASE_URL`).
- **Backend:** Render using [`render.yaml`](render.yaml) (Web Service, `rootDir: server`, `healthCheckPath: /api/health`). Note: Render free tier spins down when idle unless pinged every 5 minutes by UptimeRobot.
- **Frontend:** Vercel (`Root Directory: client`, [`client/vercel.json`](client/vercel.json) handles SPA rewrites). Set `VITE_API_URL` and `VITE_WS_URL` (`wss://...`).

---

## Verification Summary

### Verified
- Automated unit & contract tests: **47/47 passed** (`npm.cmd test`).
- PostgreSQL integration tests on isolated `_test` DB: **20/20 passed** (`npm.cmd run test:integration`).
- Live production QA (`qa-live.mjs` vs Render): **19/19 passed**, including API contract, RBAC (`403`), prediction locking & duplicate `409`, concurrent chat rate limit (`[201,201,201,201,201,429]`), moderation (`422`), Ask DB grounding & refusal, 50 simultaneous WS clients (`missed=0`, `duplicates=0`), and `since=` reconnect replay.
- Same-clock localhost 50-client WS latency: `p50=1ms`, `p95=2ms`, `p99=2ms`, `max=2ms`.
- Isolated restart recovery + AI-keys-removed test (`qa-restart-no-ai.mjs`): contiguous `seq 1..6`, fallback commentary persisted, `health=ok`.
- Vercel SPA routes verified: `/` and `/match/demo` both return `200 OK`; CORS header matches Vercel origin.
- Production frontend build with route code-splitting (`vite build`).
- Secret hygiene: `.env` and local-only files excluded from Git.

### Pending Manual / External Checks
- Interactive visual browser check across phone (`390×844`) and desktop (`1280×800`) viewports.
- UptimeRobot 5-minute monitor email alert confirmation on the deployed `/api/health` endpoint.

## Documentation
- [Architecture](ARCHITECTURE.md)
- [API Reference](docs/API.md)
- [Database Design](docs/DATABASE.md)
- [Scalability Design](docs/SCALABILITY.md)
- [AI Design & Quotas](docs/AI_DESIGN.md)
