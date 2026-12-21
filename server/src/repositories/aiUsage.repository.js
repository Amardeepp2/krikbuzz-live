import { getPrismaClient } from '../config/prisma.js';

export function getUtcDayString(date = new Date()) {
  return date.toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
}

/**
 * Persistent daily AI usage counter backed by PostgreSQL (`AiDailyUsage`).
 * Ensures server restarts NEVER reset Groq/Gemini/feature daily caps.
 */
export function createAiUsageRepository(prisma = getPrismaClient()) {
  return {
    /**
     * Atomically check BOTH provider cap and feature cap, incrementing by 1
     * only if both remain strictly below their daily limits.
     */
    async tryConsume({
      provider,
      feature,
      providerLimit,
      featureLimit,
      day = getUtcDayString(),
    }) {
      return prisma.$transaction(async (tx) => {
        // Advisory lock scoped to the transaction prevents concurrent double-spend across processes.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ai_usage:${day}`}))`;

        const rows = await tx.aiDailyUsage.findMany({
          where: { day },
        });

        const providerUsed = rows
          .filter((r) => r.provider === provider)
          .reduce((sum, r) => sum + r.count, 0);
        const featureUsed = rows
          .filter((r) => r.feature === feature)
          .reduce((sum, r) => sum + r.count, 0);

        if (providerUsed >= providerLimit) {
          return {
            allowed: false,
            reason: 'PROVIDER_DAILY_LIMIT',
            day,
            provider,
            feature,
            providerUsed,
            featureUsed,
          };
        }

        if (featureUsed >= featureLimit) {
          return {
            allowed: false,
            reason: 'FEATURE_DAILY_LIMIT',
            day,
            provider,
            feature,
            providerUsed,
            featureUsed,
          };
        }

        const updated = await tx.aiDailyUsage.upsert({
          where: {
            day_provider_feature: { day, provider, feature },
          },
          update: {
            count: { increment: 1 },
          },
          create: {
            day,
            provider,
            feature,
            count: 1,
          },
        });

        return {
          allowed: true,
          reason: null,
          day,
          provider,
          feature,
          providerUsed: providerUsed + 1,
          featureUsed: featureUsed + 1,
          count: updated.count,
        };
      });
    },

    async getSummary(day = getUtcDayString()) {
      const rows = await prisma.aiDailyUsage.findMany({
        where: { day },
      });

      const summary = {
        day,
        providers: { groq: 0, gemini: 0 },
        features: { commentary: 0, ask: 0, moderation: 0 },
      };

      for (const row of rows) {
        summary.providers[row.provider] = (summary.providers[row.provider] || 0) + row.count;
        summary.features[row.feature] = (summary.features[row.feature] || 0) + row.count;
      }

      return summary;
    },

    async pruneOlderThanDays(days = 30, now = new Date()) {
      const cutoffDate = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
      const cutoffDay = getUtcDayString(cutoffDate);
      const result = await prisma.aiDailyUsage.deleteMany({
        where: {
          day: { lt: cutoffDay },
        },
      });
      return result.count;
    },
  };
}
