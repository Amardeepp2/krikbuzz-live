import { tooManyRequests } from '../utils/errors.js';

/**
 * Per-user sliding-window rate limiter for fan chat.
 * Enforces max 5 messages per user in any rolling 10-second window.
 */
export function createUserChatRateLimiter({
  maxMessages = 5,
  windowMs = 10_000,
  now = () => Date.now(),
} = {}) {
  const userBuckets = new Map(); // userId -> number[]

  function middleware(req, res, next) {
    const userId = req.user?.id;
    if (!userId) {
      return next();
    }

    const currentTime = now();
    const cutoff = currentTime - windowMs;
    const timestamps = (userBuckets.get(userId) || []).filter((t) => t > cutoff);

    if (timestamps.length >= maxMessages) {
      const retryAfterSec = Math.max(1, Math.ceil((timestamps[0] + windowMs - currentTime) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      userBuckets.set(userId, timestamps);
      return next(
        tooManyRequests(`Chat rate limit exceeded: maximum ${maxMessages} messages per ${windowMs / 1000} seconds`),
      );
    }

    timestamps.push(currentTime);
    userBuckets.set(userId, timestamps);

    // Opportunistically prune idle user entries to bound memory.
    if (userBuckets.size > 5000) {
      for (const [id, times] of userBuckets.entries()) {
        if (times.every((t) => t <= cutoff)) {
          userBuckets.delete(id);
        }
      }
    }

    return next();
  }

  middleware.reset = () => userBuckets.clear();
  return middleware;
}
