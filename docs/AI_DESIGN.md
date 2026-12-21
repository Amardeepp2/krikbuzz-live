# Krikbuzz Live — AI Design, Failover & Free-Tier Quotas

## Provider Failover Chain (`server/src/ai/provider.js`)
Primary provider is **Groq** (`openai/gpt-oss-20b`), with automatic failover to **Gemini** (`gemini-2.5-flash`) on Groq HTTP `429`, timeout, network/API error, or exhausted Groq daily quota.

Uses Node 22 native `fetch` + `AbortSignal.timeout`. API keys stay strictly server-side and are never logged or exposed.

## Persistent Daily Quotas (`AiDailyUsage`)
Saved in PostgreSQL keyed by UTC `YYYY-MM-DD`, `provider`, and `feature` — **restarts never reset counts**:
- **Groq:** `100` calls/day (`AI_GROQ_DAILY_LIMIT`)
- **Gemini:** `20` calls/day (`AI_GEMINI_DAILY_LIMIT`)
- **Commentary:** `60` calls/day (`AI_COMMENTARY_DAILY_LIMIT`)
- **Ask the Match:** `20` calls/day (`AI_ASK_DAILY_LIMIT`)
- **Moderation:** `20` calls/day (`AI_MODERATION_DAILY_LIMIT`)

Per-provider sliding-window RPM limiting (`AI_MAX_RPM`, default `8`) and HTTP `429` cooldown (`AI_COOLDOWN_MS`, default `30s`) prevent burst exhaustion.

## Feature Behaviour
1. **Batched Async Commentary (`server/src/jobs/commentaryWorker.js`):**
   - Immediately stores deterministic `FALLBACK` commentary per ball (zero broadcast delay).
   - Batches **10 balls per AI call** (`AI_COMMENTARY_BATCH_SIZE=10`) **only while WebSocket clients are connected**.
   - Single-ball fields only per object; strict JSON array response updates rows to `GENERATED` and broadcasts separate WS `commentary` events.
2. **Two-Stage Chat Moderation (`server/src/ai/moderation.js`):**
   - Local deterministic rules run first (0 AI calls when rejecting abuse/threats/spam).
   - Only passing messages may call AI moderation (max 20/day). On failure/quota end, keeps deterministic verdict.
3. **Grounded Ask the Match (`server/src/ai/askMatch.js`):**
   - 10 common stats intents answer deterministically from cached/DB facts (**0 AI calls**).
   - Broader match-scoped questions use AI (max 20/day) grounded strictly in verified facts JSON with numeric-claim validation (`validateNumericClaims`).
   - Unsupported/external/predictive questions and exhausted quota return `"I don't have enough verified match data to answer that question."`.
