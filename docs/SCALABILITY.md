# Krikbuzz Live — Scalability Design (Outline)

This document will be expanded in Stage 7 after WebSocket and AI workers are benchmarked.

Target architecture for 100,000+ concurrent fans:
- Stateless horizontally scaled API & WebSocket gateways behind an L7 load balancer.
- Redis Pub/Sub fan-out for committed ball events (PostgreSQL remains source of truth).
- PgBouncer connection pooling + PostgreSQL read replicas for replay/leaderboard queries.
- Asynchronous AI worker queue for commentary generation and innings summaries.
- Per-connection backpressure limits and structured slow-client disconnection.
