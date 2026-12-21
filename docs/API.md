# Krikbuzz Live — API Reference (Stage 1)

Base URL: `http://localhost:3001/api`

All error responses use a consistent JSON envelope:
```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable message",
    "details": []
  }
}
```

## Health
### `GET /api/health`
Checks API availability and PostgreSQL connectivity (`SELECT 1`).
- **200 OK**: `{ "status": "ok", "database": "connected", "uptime": 12, "timestamp": "..." }`
- **503 Service Unavailable**: `{ "status": "error", "database": "disconnected", "uptime": 12, "timestamp": "..." }`

## Authentication
### `POST /api/auth/signup`
Creates a `FAN` account. Any client-supplied `role` is ignored.
- Request: `{ "name": "Fan", "email": "fan@example.com", "password": "secure-password" }`
- **201 Created**:
```json
{
  "token": "JWT_TOKEN",
  "user": {
    "id": "USER_ID",
    "name": "Fan",
    "email": "fan@example.com",
    "role": "fan"
  }
}
```
- **400 Bad Request**: Validation error.
- **409 Conflict**: Duplicate email.
- **429 Too Many Requests**: Auth rate limit exceeded.

### `POST /api/auth/login`
- Request: `{ "email": "fan@example.com", "password": "secure-password" }`
- **200 OK**: Same shape as signup.
- **401 Unauthorized**: Invalid email or password (generic message prevents account enumeration).

### `GET /api/auth/me`
Requires `Authorization: Bearer <JWT_TOKEN>`.
- **200 OK**: `{ "user": { "id", "name", "email", "role" } }`
- **401 Unauthorized**: Missing, malformed, invalid, or expired token.

## Matches
### `GET /api/matches`
Returns all matches ordered by `id`.
- **200 OK**: `{ "matches": [ ... ] }`

### `GET /api/matches/:id`
Returns match details plus `totalBalls` and `latestBall` from PostgreSQL.
- **200 OK**: `{ "match": { ... } }`
- **404 Not Found**: Unknown match ID.

### `GET /api/matches/:id/balls?since=0&limit=100`
Replay endpoint returning persisted deliveries with `seq > since` ordered ascending by `seq`.
- `since`: integer >= 0 (default `0`).
- `limit`: integer 1..500 (default `100`).
- **200 OK**:
```json
{
  "matchId": "demo",
  "since": 0,
  "count": 2,
  "lastSeq": 2,
  "currentMatchSeq": 2,
  "balls": [ ... ]
}
```

### `GET /api/matches/:id/scoreboard`
Reconstructs the authoritative scoreboard from persisted deliveries for the current cycle (overs from legal balls only, run rate, extras breakdown, target/RRR in innings 2, batting & bowling cards, current over, and recent deliveries).
- **200 OK**: `{ "scoreboard": { ... } }`
- **404 Not Found**: Unknown match ID.

### `POST /api/matches/:id/simulate` (ADMIN ONLY)
Requires `Authorization: Bearer <ADMIN_JWT_TOKEN>`. Controls the simulator lifecycle.
- Request: `{ "action": "start" | "pause" | "resume" }`
- **200 OK**: `{ "action": "...", "match": { ... }, "simulator": { ... } }`
- **401 Unauthorized**: Missing/invalid token.
- **403 Forbidden**: Authenticated user is a `FAN`.

## WebSocket Real-Time Protocol
Connect to:
```
ws://localhost:3001/ws?matchId=demo&since=25
```
- `matchId`: required (`[a-zA-Z0-9_-]{1,64}`).
- `since`: optional non-negative integer. When provided, replays every persisted delivery with `seq > since` in ascending order using race-free buffering, emits `sync_complete`, then streams live events.
- Malformed query parameters close with code `1008`.

### Server -> Client `ball` event
```json
{
  "type": "ball",
  "seq": 26,
  "matchId": "demo",
  "cycleId": 1,
  "innings": 1,
  "over": 5,
  "ball": 2,
  "batter": "A. Sharma",
  "nonStriker": "R. Verma",
  "bowler": "D. Chahar",
  "runs": 4,
  "batsmanRuns": 4,
  "extras": 0,
  "totalRuns": 4,
  "extraType": null,
  "isLegal": true,
  "wicket": false,
  "wicketType": null,
  "dismissedBatter": null,
  "commentary": "FOUR! A. Sharma finds the boundary.",
  "publishedAt": 1734780000000
}
```

### Server -> Client `sync_complete` event
```json
{
  "type": "sync_complete",
  "matchId": "demo",
  "lastSeq": 28,
  "replayed": 3
}
```

## Predictions & Leaderboard (Stage 4)
### `POST /api/matches/:id/predictions` (Authenticated)
- Request: `{ "innings": 1, "over": 5, "bucket": "6-10" }` (buckets: `"0-5"`, `"6-10"`, `"11+"`).
- **201 Created**: `{ "prediction": { ... } }`
- **400 Bad Request**: Invalid bucket, innings, or over.
- **409 Conflict**: Target over already started/completed or duplicate prediction for this over.

### `GET /api/matches/:id/predictions/me` (Authenticated)
Returns the authenticated user's leaderboard standing and prediction history for the match.

### `GET /api/matches/:id/leaderboard`
Returns ranked users sorted by `totalPoints DESC`, `correctPredictions DESC`, deterministic tie-breaker.
Also broadcast via WebSocket as `{ "type": "leaderboard", "matchId": "demo", "scoredOver": {...}, "leaderboard": [...] }` after an over finishes and is scored idempotently.

## Fan Chat (Stage 5)
### `GET /api/matches/:id/chat?limit=50&before=<ISO>`
Returns paginated approved chat messages ordered oldest -> newest.

### `POST /api/matches/:id/chat` (Authenticated)
- Rate limit: **5 messages per user per 10 seconds** (`429` on 6th message).
- Moderation runs **before** persistence or broadcast (`422` `MODERATION_REJECTED` on abuse/threats/spam).
- Request: `{ "text": "What a shot!" }`
- **201 Created**: `{ "message": { "id", "matchId", "userId", "userName", "text", "createdAt" } }`
- Broadcasts via WebSocket as `{ "type": "chat", "matchId": "demo", "message": { ... } }`.

## Ask the Match AI (Stage 5)
### `POST /api/matches/:id/ask`
- Request: `{ "question": "Who is the top scorer?" }`
- **200 OK**: `{ "answer": "...", "grounded": true, "source": "deterministic|llm_verified|deterministic_fallback|refusal", "intent": "..." }`
- Refuses unsupported/external/speculative questions with:
  `"I don't have enough verified match data to answer that question."`

## Asynchronous AI Commentary WebSocket Event (Stage 5)
```json
{
  "type": "commentary",
  "matchId": "demo",
  "ballId": "...",
  "seq": 26,
  "text": "FOUR! A. Sharma finds the boundary.",
  "status": "generated"
}
```
