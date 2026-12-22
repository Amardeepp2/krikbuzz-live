# Krikbuzz Live — API Reference

Default local base URL: `http://localhost:3001/api`

All error responses share a consistent JSON envelope:
```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable message",
    "details": []
  }
}
```

## Health & Monitoring
### `GET /api/health`
Checks PostgreSQL connectivity, live simulator progression (`lastSeq` stall detection), database size vs. limit, and daily AI quota usage.
- **200 OK**: `{ "status": "ok", "database": "connected", "uptime": 12, "timestamp": "...", "storage": { "dbSizeMb": 11.6, "limitMb": 500, "withinLimit": true }, "simulator": { "matchId": "demo", "status": "live", "running": true, "lastSeq": 398, "stalled": false }, "aiQuota": { ... } }`
- **503 Service Unavailable**: PostgreSQL unreachable (`status: "error"`) or `LIVE` simulator stalled past `SIMULATOR_STALL_THRESHOLD_MS` (`status: "stalled"`). Intentionally paused matches remain `200 OK`.

## Authentication
### `POST /api/auth/signup`
Creates a `FAN` account. Any client-supplied `role` is ignored.
- Request: `{ "name": "Fan", "email": "fan@example.com", "password": "secure-password" }`
- **201 Created**: `{ "token": "JWT_TOKEN", "user": { "id": "...", "name": "Fan", "email": "fan@example.com", "role": "fan" } }`
- **400 Bad Request**: Validation error.
- **409 Conflict**: Duplicate email.
- **429 Too Many Requests**: Auth rate limit exceeded.

### `POST /api/auth/login`
- Request: `{ "email": "fan@example.com", "password": "secure-password" }`
- **200 OK**: Same response shape as signup.
- **401 Unauthorized**: Generic invalid credentials message (prevents account enumeration).

### `GET /api/auth/me`
Requires `Authorization: Bearer <JWT_TOKEN>`.
- **200 OK**: `{ "user": { "id", "name", "email", "role" } }`
- **401 Unauthorized**: Missing, malformed, invalid, or expired token.

## Matches & Live Scoreboard
### `GET /api/matches`
Returns all matches ordered by `id`.

### `GET /api/matches/:id`
Returns match metadata plus `totalBalls` and `latestBall`.

### `GET /api/matches/:id/scoreboard`
Returns the authoritative scoreboard computed from persisted deliveries for the current cycle (overs from legal balls only, run rate, extras breakdown, target/RRR in innings 2, batting & bowling cards, current over, and recent deliveries).

### `GET /api/matches/:id/balls?since=0&limit=100`
Replay endpoint returning persisted deliveries with `seq > since` ordered ascending by `seq`. (`since >= 0`, `limit` 1..500.)

### `POST /api/matches/:id/simulate` (Admin Only)
Requires `Authorization: Bearer <ADMIN_JWT_TOKEN>`.
- Request: `{ "action": "start" | "pause" | "resume" }`
- **200 OK**: `{ "action": "...", "match": { ... }, "simulator": { ... } }`
- **403 Forbidden**: Authenticated user is a `FAN`.

## Predictions & Leaderboard
### `POST /api/matches/:id/predictions` (Authenticated)
- Request: `{ "innings": 1, "over": 5, "bucket": "6-10" }` (allowed buckets: `"0-5"`, `"6-10"`, `"11+"`).
- Scoring: **10 pts** exact, **3 pts** adjacent, **0 pts** non-adjacent.
- **201 Created**: `{ "prediction": { ... } }`
- **409 Conflict**: Target over already started/completed or duplicate prediction for that over.

### `GET /api/matches/:id/predictions/me` (Authenticated)
Returns the authenticated user's leaderboard standing and prediction history.

### `GET /api/matches/:id/leaderboard`
Returns ranked users sorted by `totalPoints DESC`, `correctPredictions DESC`, then deterministic tie-breaker.

## Fan Chat
### `GET /api/matches/:id/chat?limit=50&before=<ISO>`
Returns paginated approved messages ordered oldest → newest.

### `POST /api/matches/:id/chat` (Authenticated)
- Rate limit: **5 messages per user per 10 seconds** (`429` on 6th attempt).
- Moderation executes **before** persistence or broadcast (`422` `MODERATION_REJECTED` on abuse/threats/spam).
- Request: `{ "text": "What a shot!" }`
- **201 Created**: `{ "message": { "id", "matchId", "userId", "userName", "text", "createdAt" } }`

## Ask the Match AI
### `POST /api/matches/:id/ask`
- Request: `{ "question": "Who is the top scorer?" }`
- **200 OK**: `{ "answer": "...", "grounded": true, "source": "deterministic|llm_verified|refusal", "intent": "..." }`
- Unsupported, speculative, or exhausted queries return:
  `"I don't have enough verified match data to answer that question."`

## WebSocket Protocol
Connect to `ws://<host>/ws?matchId=demo&since=<lastSeq>` (use `wss://` in production).
Malformed parameters close with code `1008`.

| Event `type` | Payload |
| --- | --- |
| `ball` | `{ type, seq, matchId, cycleId, innings, over, ball, batter, nonStriker, bowler, runs, batsmanRuns, extras, totalRuns, extraType, isLegal, wicket, wicketType, dismissedBatter, commentary, publishedAt }` |
| `sync_complete` | `{ type: "sync_complete", matchId, lastSeq, replayed }` |
| `commentary` | `{ type: "commentary", matchId, ballId, seq, text, status: "generated"\|"fallback" }` |
| `chat` | `{ type: "chat", matchId, message }` |
| `leaderboard` | `{ type: "leaderboard", matchId, scoredOver, leaderboard }` |
| `error` | `{ type: "error", code, message }` |
