import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { getConfig } from './config/env.js';
import { checkDatabaseConnection } from './config/prisma.js';
import { createUserRepository } from './repositories/user.repository.js';
import { createMatchRepository } from './repositories/match.repository.js';
import { createBallRepository } from './repositories/ball.repository.js';
import { createPredictionRepository } from './repositories/prediction.repository.js';
import { createChatRepository } from './repositories/chat.repository.js';
import { createAiProvider } from './ai/provider.js';
import { createModerationService } from './ai/moderation.js';
import { createAskMatchService } from './ai/askMatch.js';
import { createAuthService } from './services/auth.service.js';
import { createHealthService } from './services/health.service.js';
import { createMatchService } from './services/match.service.js';
import { createPredictionService } from './services/prediction.service.js';
import { createChatService } from './services/chat.service.js';
import { createAuthController } from './controllers/auth.controller.js';
import { createHealthController } from './controllers/health.controller.js';
import { createMatchController } from './controllers/match.controller.js';
import { createPredictionController } from './controllers/prediction.controller.js';
import { createChatController } from './controllers/chat.controller.js';
import { createAskController } from './controllers/ask.controller.js';
import { createAuthenticateMiddleware } from './middleware/auth.middleware.js';
import { createRateLimiter } from './middleware/rateLimit.middleware.js';
import { createUserChatRateLimiter } from './middleware/chatRateLimit.middleware.js';
import { createErrorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { createApiRouter } from './routes/index.js';
import { forbidden } from './utils/errors.js';

/**
 * Build and configure the Express application.
 * Dependencies may be injected for isolated unit/contract testing while production
 * wires real Prisma repositories and PostgreSQL health checks.
 */
export function createApp(overrides = {}) {
  const config = overrides.config || getConfig();
  const userRepository = overrides.userRepository || createUserRepository();
  const matchRepository = overrides.matchRepository || createMatchRepository();
  const ballRepository = overrides.ballRepository || createBallRepository();
  const predictionRepository = overrides.predictionRepository || createPredictionRepository();
  const chatRepository = overrides.chatRepository || createChatRepository();
  const matchCache = overrides.matchCache || null;
  const aiUsageRepository = overrides.aiUsageRepository || null;
  const aiProvider =
    overrides.aiProvider || createAiProvider(config.ai, { aiUsageRepository });
  const moderationService =
    overrides.moderationService || createModerationService({ aiProvider });
  const checkDatabase = overrides.checkDatabase || checkDatabaseConnection;

  const healthService = createHealthService({
    checkDatabase,
    getSimulatorHealth: overrides.getSimulatorHealth || null,
    getDatabaseSizeMb: overrides.getDatabaseSizeMb || null,
    getAiQuotaSummary: overrides.getAiQuotaSummary || null,
    dbSizeLimitMb: config.storage?.dbSizeLimitMb || 500,
    stallThresholdMs: config.simulator?.stallThresholdMs || 30_000,
  });
  const authService = createAuthService({ userRepository, config });
  const matchService = createMatchService({
    matchRepository,
    ballRepository,
    matchCache,
    simulatorRegistry: overrides.simulatorRegistry || null,
  });
  const predictionService = createPredictionService({
    matchRepository,
    predictionRepository,
    wsHub: overrides.wsHub || null,
  });
  const chatService = createChatService({
    matchRepository,
    chatRepository,
    moderationService,
    wsHub: overrides.wsHub || null,
  });
  const askMatchService =
    overrides.askMatchService ||
    createAskMatchService({
      matchRepository,
      ballRepository,
      matchCache,
      aiProvider,
    });

  const healthController = createHealthController({ healthService });
  const authController = createAuthController({ authService });
  const matchController = createMatchController({ matchService });
  const predictionController = createPredictionController({ predictionService });
  const chatController = createChatController({ chatService });
  const askController = createAskController({ askMatchService });
  const chatRateLimiter = overrides.chatRateLimiter || createUserChatRateLimiter();

  const authenticate = createAuthenticateMiddleware({
    jwtSecret: config.jwtSecret,
    userRepository,
  });

  const authRateLimiter = createRateLimiter({
    windowMs: config.authRateLimit.windowMs,
    max: config.authRateLimit.max,
    message: 'Too many authentication attempts, please try again later',
  });

  const apiRateLimiter = createRateLimiter({
    windowMs: config.apiRateLimit.windowMs,
    max: config.apiRateLimit.max,
    message: 'Too many API requests, please slow down',
  });

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(helmet());

  const allowedOrigins = new Set(config.corsOrigins);
  app.use(
    cors({
      origin(origin, callback) {
        // Allow non-browser clients (curl, server-to-server, tests) without Origin header.
        if (!origin || allowedOrigins.has(origin) || allowedOrigins.has('*')) {
          return callback(null, true);
        }
        return callback(forbidden('Origin not allowed by CORS policy'));
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '100kb' }));
  app.use('/api', apiRateLimiter);

  app.use(
    '/api',
    createApiRouter({
      healthController,
      authController,
      matchController,
      predictionController,
      chatController,
      askController,
      chatRateLimiter,
      authenticate,
      authRateLimiter,
    }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler({ isProduction: config.isProduction }));

  return app;
}
