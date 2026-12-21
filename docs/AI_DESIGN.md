# Krikbuzz Live — AI Design (Outline)

This document will be expanded in Stage 5 when the AI provider abstraction is implemented.

Planned components:
- Provider interface supporting Gemini or Groq via environment variables (no keys exposed to frontend).
- Asynchronous ball commentary (single-ball context only, deterministic fallback).
- Two-stage fan chat moderation (fast deterministic checks + optional LLM moderation, HTTP 422 on abuse).
- Grounded "Ask the Match" assistant (verified PostgreSQL facts only, numeric claim validation, refusal on missing data).
