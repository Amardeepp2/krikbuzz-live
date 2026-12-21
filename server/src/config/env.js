import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load repository root .env first, then optional server/.env (without overwriting existing env vars).
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
  JWT_EXPIRES_IN: z.string().min(1).default('24h'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  DEMO_MATCH_ID: z.string().min(1).default('demo'),
  SIMULATOR_INTERVAL_MS: z.coerce.number().int().min(100).max(3000).default(2500),
  SIMULATOR_STALL_THRESHOLD_MS: z.coerce.number().int().min(5000).max(300_000).default(30_000),
  SIMULATOR_AUTO_START: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  BALL_RETENTION_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  RETENTION_INTERVAL_MS: z.coerce.number().int().min(60_000).max(86_400_000).default(6 * 60 * 60 * 1000),
  DB_SIZE_LIMIT_MB: z.coerce.number().int().min(50).max(100_000).default(500),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  API_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60 * 1000),
  API_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  AI_PROVIDER: z.enum(['groq', 'gemini', 'none']).optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().default('openai/gpt-oss-20b'),
  AI_TIMEOUT_MS: z.coerce.number().int().min(200).max(30_000).default(4000),
  AI_MAX_RPM: z.coerce.number().int().min(1).max(600).default(8),
  AI_COOLDOWN_MS: z.coerce.number().int().min(1000).max(300_000).default(30_000),
  AI_GROQ_DAILY_LIMIT: z.coerce.number().int().min(0).max(100_000).default(100),
  AI_GEMINI_DAILY_LIMIT: z.coerce.number().int().min(0).max(100_000).default(20),
  AI_COMMENTARY_DAILY_LIMIT: z.coerce.number().int().min(0).max(100_000).default(60),
  AI_ASK_DAILY_LIMIT: z.coerce.number().int().min(0).max(100_000).default(20),
  AI_MODERATION_DAILY_LIMIT: z.coerce.number().int().min(0).max(100_000).default(20),
  AI_COMMENTARY_BATCH_SIZE: z.coerce.number().int().min(1).max(20).default(10),
});

let cachedConfig = null;

/**
 * Validate and load runtime environment variables.
 * Never prints secret values in validation error messages.
 */
export function loadConfig(rawEnv = process.env) {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'ENV'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const data = parsed.data;
  const corsOrigins = data.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return Object.freeze({
    nodeEnv: data.NODE_ENV,
    isProduction: data.NODE_ENV === 'production',
    isTest: data.NODE_ENV === 'test',
    port: data.PORT,
    logLevel: data.LOG_LEVEL,
    databaseUrl: data.DATABASE_URL,
    jwtSecret: data.JWT_SECRET,
    jwtExpiresIn: data.JWT_EXPIRES_IN,
    bcryptRounds: data.BCRYPT_ROUNDS,
    corsOrigins,
    demoMatchId: data.DEMO_MATCH_ID,
    simulator: Object.freeze({
      intervalMs: data.SIMULATOR_INTERVAL_MS,
      stallThresholdMs: data.SIMULATOR_STALL_THRESHOLD_MS,
      autoStart: data.SIMULATOR_AUTO_START ?? data.NODE_ENV !== 'test',
    }),
    storage: Object.freeze({
      ballRetentionDays: data.BALL_RETENTION_DAYS,
      retentionIntervalMs: data.RETENTION_INTERVAL_MS,
      dbSizeLimitMb: data.DB_SIZE_LIMIT_MB,
    }),
    authRateLimit: Object.freeze({
      windowMs: data.AUTH_RATE_LIMIT_WINDOW_MS,
      max: data.AUTH_RATE_LIMIT_MAX,
    }),
    apiRateLimit: Object.freeze({
      windowMs: data.API_RATE_LIMIT_WINDOW_MS,
      max: data.API_RATE_LIMIT_MAX,
    }),
    ai: Object.freeze({
      // Default primary order prefers Groq (100/day) with automatic Gemini (20/day) failover.
      provider:
        data.AI_PROVIDER ||
        (data.GROQ_API_KEY?.trim() ? 'groq' : data.GEMINI_API_KEY?.trim() ? 'gemini' : 'none'),
      geminiApiKey: data.GEMINI_API_KEY?.trim() || '',
      geminiModel: data.GEMINI_MODEL,
      groqApiKey: data.GROQ_API_KEY?.trim() || '',
      groqModel: data.GROQ_MODEL,
      timeoutMs: data.AI_TIMEOUT_MS,
      maxRpm: data.AI_MAX_RPM,
      cooldownMs: data.AI_COOLDOWN_MS,
      providerDailyLimits: Object.freeze({
        groq: data.AI_GROQ_DAILY_LIMIT,
        gemini: data.AI_GEMINI_DAILY_LIMIT,
      }),
      featureDailyLimits: Object.freeze({
        commentary: data.AI_COMMENTARY_DAILY_LIMIT,
        ask: data.AI_ASK_DAILY_LIMIT,
        moderation: data.AI_MODERATION_DAILY_LIMIT,
      }),
      commentaryBatchSize: data.AI_COMMENTARY_BATCH_SIZE,
    }),
  });
}

export function getConfig() {
  if (!cachedConfig) {
    cachedConfig = loadConfig();
  }
  return cachedConfig;
}
