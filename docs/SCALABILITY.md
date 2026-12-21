# Krikbuzz Live — Scalability Design

## Pub/Sub Adapter & Multi-Instance WebSocket Fan-Out
The WebSocket hub (`server/src/websocket/wsHub.js`) publishes committed delivery events through a pluggable pub/sub interface (`server/src/websocket/pubsub.js`):
- **Single instance (default):** `createLocalPubSub()` fans out committed deliveries in-process.
- **Multi-instance (Redis Pub/Sub):** Swap in a Redis adapter implementing `publish`, `subscribe`, `unsubscribe`, and `close`. When instance A commits a ball to PostgreSQL, it publishes once to `match:<id>:events`; every instance receives it and broadcasts once to its locally connected clients.

PostgreSQL remains the authoritative source of truth. Reconnecting clients always replay missed deliveries (`seq > since`) from PostgreSQL before draining buffered live events from the pub/sub stream, ensuring zero gaps and zero duplicates even during failovers.

## Target Architecture for 100,000+ Concurrent Fans
- Stateless horizontally scaled API & WebSocket gateways behind an L7 load balancer.
- Redis Pub/Sub fan-out for committed ball events (PostgreSQL remains source of truth).
- PgBouncer connection pooling + PostgreSQL read replicas for replay/leaderboard queries.
- Asynchronous AI worker queue for commentary generation and innings summaries.
- Per-connection backpressure limits (`maxBufferedBytes = 1 MB`) and structured slow-client disconnection (`1013`).
