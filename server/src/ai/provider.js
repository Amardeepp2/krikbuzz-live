import { createAiRateLimiter } from './rateLimiter.js';
import { logger } from '../config/logger.js';

const DEFAULT_PROVIDER_LIMITS = Object.freeze({
  groq: 100,
  gemini: 20,
});

const DEFAULT_FEATURE_LIMITS = Object.freeze({
  commentary: 60,
  ask: 20,
  moderation: 20,
});

/**
 * Multi-provider AI adapter with automatic Groq -> Gemini failover,
 * sliding-window RPM limiting, and PostgreSQL-persisted daily quotas.
 *
 * Security & Reliability:
 * - API keys stay strictly server-side and are never logged or leaked in errors.
 * - Uses AbortSignal.timeout for hard request timeouts.
 * - On Groq 429, timeout, error, or daily-cap exhaustion, automatically tries Gemini.
 */
export function createAiProvider(
  aiConfig = {},
  {
    fetchImpl = globalThis.fetch,
    aiUsageRepository = null,
    groqLimiter = null,
    geminiLimiter = null,
  } = {},
) {
  const timeoutMs = aiConfig.timeoutMs || 4000;
  const maxRpm = aiConfig.maxRpm || 8;
  const cooldownMs = aiConfig.cooldownMs || 30_000;

  const providerDailyLimits = {
    ...DEFAULT_PROVIDER_LIMITS,
    ...(aiConfig.providerDailyLimits || {}),
  };
  const featureDailyLimits = {
    ...DEFAULT_FEATURE_LIMITS,
    ...(aiConfig.featureDailyLimits || {}),
  };

  const groqKey = aiConfig.groqApiKey || '';
  const geminiKey = aiConfig.geminiApiKey || '';
  const groqModel = aiConfig.groqModel || 'openai/gpt-oss-20b';
  const geminiModel = aiConfig.geminiModel || 'gemini-2.5-flash';

  const limiters = {
    groq: groqLimiter || createAiRateLimiter({ maxRpm, cooldownMs }),
    gemini: geminiLimiter || createAiRateLimiter({ maxRpm, cooldownMs }),
  };

  const preferredOrder = [];
  if (aiConfig.provider === 'gemini') {
    if (geminiKey) preferredOrder.push('gemini');
    if (groqKey) preferredOrder.push('groq');
  } else if (aiConfig.provider !== 'none') {
    // Default free-tier strategy: Groq (100/day) first, Gemini (20/day) failover.
    if (groqKey) preferredOrder.push('groq');
    if (geminiKey) preferredOrder.push('gemini');
  }

  const isConfigured = preferredOrder.length > 0;
  const primaryProvider = preferredOrder[0] || 'none';

  async function callGroq({ systemPrompt, userPrompt, temperature, maxTokens }) {
    const endpoint = 'https://api.groq.com/openai/v1/chat/completions';
    const messages = [];
    if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
    messages.push({ role: 'user', content: userPrompt });

    const body = {
      model: groqModel,
      messages,
      temperature,
      // Ensure reasoning models (e.g. gpt-oss-120b) always have headroom for visible output.
      max_tokens: Math.max(maxTokens, 256),
    };
    if (/gpt-oss|r1|qwen3|reason/i.test(groqModel)) {
      body.reasoning_effort = 'low';
    }

    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${groqKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.status === 429) {
      const retryHeader = Number.parseInt(res.headers?.get?.('retry-after') || '', 10);
      limiters.groq.recordRateLimited(
        Number.isFinite(retryHeader) ? retryHeader * 1000 : undefined,
      );
      const err = new Error('Groq rate limit exceeded (429)');
      err.code = 'AI_RATE_LIMITED';
      throw err;
    }

    if (!res.ok) {
      const err = new Error(`Groq API request failed with status ${res.status}`);
      err.code = 'AI_HTTP_ERROR';
      throw err;
    }

    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content?.trim();
    if (!text) {
      const err = new Error('Groq returned empty completion');
      err.code = 'AI_EMPTY_RESPONSE';
      throw err;
    }
    return text;
  }

  async function callGemini({ systemPrompt, userPrompt, temperature, maxTokens }) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent`;
    const body = {
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature,
        // Ensure thinking-enabled Gemini models always have room for the visible text part.
        maxOutputTokens: Math.max(maxTokens, 256),
        thinkingConfig: { thinkingBudget: 0 },
      },
    };
    if (systemPrompt) {
      body.systemInstruction = { parts: [{ text: systemPrompt }] };
    }

    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': geminiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.status === 429) {
      const retryHeader = Number.parseInt(res.headers?.get?.('retry-after') || '', 10);
      limiters.gemini.recordRateLimited(
        Number.isFinite(retryHeader) ? retryHeader * 1000 : undefined,
      );
      const err = new Error('Gemini rate limit exceeded (429)');
      err.code = 'AI_RATE_LIMITED';
      throw err;
    }

    if (!res.ok) {
      const err = new Error(`Gemini API request failed with status ${res.status}`);
      err.code = 'AI_HTTP_ERROR';
      throw err;
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const textPart = parts.find((p) => !p?.thought && typeof p?.text === 'string') || parts[0];
    const text = textPart?.text?.trim();
    if (!text) {
      const err = new Error('Gemini returned empty completion');
      err.code = 'AI_EMPTY_RESPONSE';
      throw err;
    }
    return text;
  }

  async function callProvider(providerName, params) {
    if (providerName === 'groq') return callGroq(params);
    if (providerName === 'gemini') return callGemini(params);
    const err = new Error(`Unsupported AI provider: ${providerName}`);
    err.code = 'AI_UNSUPPORTED_PROVIDER';
    throw err;
  }

  return {
    provider: primaryProvider,
    providers: [...preferredOrder],
    isConfigured,
    providerDailyLimits,
    featureDailyLimits,

    getRateLimitStats() {
      return {
        groq: limiters.groq.getStats(),
        gemini: limiters.gemini.getStats(),
      };
    },

    async getDailyUsageSummary() {
      if (!aiUsageRepository) {
        return null;
      }
      return aiUsageRepository.getSummary();
    },

    /**
     * Generate text with automatic failover (Groq -> Gemini).
     * Checks both sliding-window RPM limit and persistent DB daily quota per feature/provider.
     */
    async generateText({
      systemPrompt = '',
      userPrompt,
      temperature = 0.3,
      maxTokens = 120,
      reserveSlots = 0,
      feature = 'ask',
    }) {
      if (!isConfigured) {
        const err = new Error('AI provider is not configured');
        err.code = 'AI_NOT_CONFIGURED';
        throw err;
      }

      const featureLimit = featureDailyLimits[feature] ?? 0;
      let lastError = null;

      for (const providerName of preferredOrder) {
        const permit = limiters[providerName].tryAcquire({ reserveSlots });
        if (!permit.allowed) {
          lastError = Object.assign(
            new Error(`${providerName} skipped due to ${permit.reason}`),
            { code: permit.reason === 'COOLDOWN' ? 'AI_COOLDOWN' : 'AI_RPM_LIMITED' },
          );
          continue;
        }

        if (aiUsageRepository) {
          const providerLimit = providerDailyLimits[providerName] ?? 0;
          const quota = await aiUsageRepository.tryConsume({
            provider: providerName,
            feature,
            providerLimit,
            featureLimit,
          });
          if (!quota.allowed) {
            lastError = Object.assign(
              new Error(`${providerName}/${feature} skipped: ${quota.reason}`),
              { code: quota.reason },
            );
            // If the global feature quota is exhausted, trying the backup provider won't help.
            if (quota.reason === 'FEATURE_DAILY_LIMIT') {
              throw lastError;
            }
            continue;
          }
        }

        try {
          return await callProvider(providerName, {
            systemPrompt,
            userPrompt,
            temperature,
            maxTokens,
          });
        } catch (err) {
          lastError = err;
          const reason =
            err?.name === 'TimeoutError'
              ? 'AI_TIMEOUT'
              : typeof err?.code === 'string'
                ? err.code
                : err?.message;
          logger.warn('AI provider call failed; attempting failover if available', {
            provider: providerName,
            feature,
            reason,
          });
        }
      }

      throw lastError || Object.assign(new Error('All AI providers failed'), { code: 'AI_EXHAUSTED' });
    },
  };
}
