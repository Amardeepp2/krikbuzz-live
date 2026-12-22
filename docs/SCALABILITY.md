# Krikbuzz Live — Scalability Design (100,000 Concurrent Fans)

## Current Single-Instance Baseline (Measured)
- **50 simultaneous WebSocket clients (localhost):** `p50=1ms`, `p95=2ms`, `p99=2ms`, `max=2ms`, `missed=0`, `duplicates=0`.
- **PostgreSQL footprint:** `~9.93 MB` after `1,710+` deliveries (with 7-day retention pruning completed cycles).

---

## What Breaks First at 100,000 Concurrent Fans?

In exact order of failure under a sudden 100k fan surge on the current single-instance architecture:

1. **Single-process file descriptors, memory & event-loop fan-out (breaks first, ~5k–20k sockets):**
   - Each open WebSocket socket consumes RAM (~10–30 KB kernel + Node buffer) and an OS file descriptor.
   - Looping `for (const sub of subscribers) sub.ws.send(raw)` across 100,000 sockets synchronously on one Node.js event loop blocks timers and pushes p99 past 1 second.
2. **PostgreSQL connection exhaustion & read storms on reconnect (breaks next):**
   - A brief deploy/network blip causes 100,000 clients to reconnect simultaneously and hit `GET /api/matches/demo/balls?since=...` or `wsHub` replay queries at once, instantly saturating free-tier PostgreSQL connection limits (20–100 connections).
3. **Single-instance in-memory state (`matchCache`, `localPubSub`, `chatRateLimiter`):**
   - Once you run multiple backend replicas, `createLocalPubSub()` only broadcasts to clients connected to the same process; `matchCache` diverges; per-user chat rate limits become N× weaker across N instances.
4. **LLM API rate limits & synchronous user chat moderation latency:**
   - Free-tier limits (Groq `100/day`, Gemini `20/day`) exhaust within minutes during high chat/Ask traffic, requiring graceful fallback to deterministic checks/answers.
5. **Render free-tier spin-down & single simulator ownership:**
   - Running multiple replicas without leader election causes duplicate simulator loops competing on `SELECT ... FOR UPDATE`.

---

## Production Architecture for 100,000 Concurrent Fans

```
100k Fans
   │
   ▼
L7 Load Balancer (sticky-less WS upgrade, TLS termination)
   ├── WS Gateway Pod 1..N (stateless, ~5k-10k sockets each)
   ├── REST API Pod 1..M   (stateless, autoscaled)
   │        │
   │        ├── Redis Cluster (Pub/Sub fan-out, distributed chat rate limiter,
   │        │                  hot replay ring buffer for last 100 balls)
   │        │
   │        └── PgBouncer ──► PostgreSQL Primary (writes, seq lock, predictions)
   │                      └── PostgreSQL Read Replicas (chat history, leaderboard, deep replay)
   │
   └── Dedicated Singleton Simulator Worker (1 leader lock via Redis/advisory lock)
            └── Async AI Worker Queue (BullMQ / Redis) for commentary & summaries
```

### Key Scaling Changes
- **Horizontal WebSocket Gateways:** Run 10–20 gateway pods behind an L7 load balancer, each handling 5k–10k sockets with `maxBufferedBytes = 1 MB` slow-consumer eviction (`1013`).
- **Redis Pub/Sub Adapter:** Replace `createLocalPubSub()` in `server/src/websocket/pubsub.js` with a Redis adapter implementing the identical `{ publish, subscribe, unsubscribe, close }` interface. Each committed ball publishes **once** to `match:<id>:events`.
- **Reconnect Thundering-Herd Protection:** Serve recent replay (`last 100 seqs`) from a Redis sorted set (`ZRANGEBYSCORE`), hitting PostgreSQL read replicas only for deeper historical replays, paired with client exponential backoff + jitter (already implemented in `useMatchSocket.js`).
- **Database Pooling & Read Replicas:** Route writes through PgBouncer to the primary; route leaderboard/history/deep-replay reads to replicas.
- **Distributed Rate Limiting:** Move `chatRateLimiter` (`5 msgs / 10s`) to a Redis Lua sliding window so limits hold globally across replicas.
- **Singleton Simulator Worker:** Isolate the autonomous ball simulator into a single worker process holding a PostgreSQL advisory lock (or Redis lease) so horizontal API scaling never spawns duplicate match loops.
- **Async AI Queue:** Push commentary batches and moderation/summary jobs onto a queue backed by dedicated paid-tier quotas and circuit breakers so LLM latency never affects HTTP/WS threads.
