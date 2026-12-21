/**
 * Sliding-window RPM rate limiter with cooldown support for external LLM APIs.
 * Protects against exhausting free-tier quotas (e.g. Gemini Flash ~5-10 RPM)
 * when deliveries arrive every 2.5-3 seconds (20-24/min).
 */
export function createAiRateLimiter({
  maxRpm = 8,
  windowMs = 60_000,
  cooldownMs = 30_000,
  now = () => Date.now(),
} = {}) {
  const timestamps = [];
  let cooldownUntil = 0;

  function prune(currentTime) {
    const cutoff = currentTime - windowMs;
    while (timestamps.length > 0 && timestamps[0] <= cutoff) {
      timestamps.shift();
    }
  }

  return {
    /**
     * Try reserving one request slot. Returns { allowed, reason, retryAfterMs }.
     * `reserveSlots` lets background commentary leave headroom for interactive requests.
     */
    tryAcquire({ reserveSlots = 0 } = {}) {
      const currentTime = now();
      if (currentTime < cooldownUntil) {
        return {
          allowed: false,
          reason: 'COOLDOWN',
          retryAfterMs: cooldownUntil - currentTime,
        };
      }

      prune(currentTime);
      const effectiveCap = Math.max(0, maxRpm - reserveSlots);
      if (timestamps.length >= effectiveCap) {
        const oldest = timestamps[0] ?? currentTime;
        return {
          allowed: false,
          reason: 'RPM_LIMIT',
          retryAfterMs: Math.max(0, oldest + windowMs - currentTime),
        };
      }

      timestamps.push(currentTime);
      return { allowed: true, reason: null, retryAfterMs: 0 };
    },

    /**
     * Called when the upstream provider responds with HTTP 429 / quota exhaustion.
     */
    recordRateLimited(retryAfterMs = cooldownMs) {
      const currentTime = now();
      cooldownUntil = Math.max(cooldownUntil, currentTime + Math.max(1000, retryAfterMs));
    },

    getStats() {
      const currentTime = now();
      prune(currentTime);
      return {
        maxRpm,
        usedInWindow: timestamps.length,
        inCooldown: currentTime < cooldownUntil,
        cooldownRemainingMs: Math.max(0, cooldownUntil - currentTime),
      };
    },
  };
}
