-- CreateTable
CREATE TABLE "AiDailyUsage" (
    "id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiDailyUsage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AiDailyUsage_count_check" CHECK ("count" >= 0),
    CONSTRAINT "AiDailyUsage_provider_check" CHECK ("provider" IN ('groq', 'gemini')),
    CONSTRAINT "AiDailyUsage_feature_check" CHECK ("feature" IN ('commentary', 'ask', 'moderation'))
);

-- CreateIndex
CREATE UNIQUE INDEX "AiDailyUsage_day_provider_feature_key" ON "AiDailyUsage"("day", "provider", "feature");

-- CreateIndex
CREATE INDEX "AiDailyUsage_day_idx" ON "AiDailyUsage"("day");

-- CreateIndex
CREATE INDEX "AiDailyUsage_day_provider_idx" ON "AiDailyUsage"("day", "provider");

-- CreateIndex
CREATE INDEX "AiDailyUsage_day_feature_idx" ON "AiDailyUsage"("day", "feature");
