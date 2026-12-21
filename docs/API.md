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
