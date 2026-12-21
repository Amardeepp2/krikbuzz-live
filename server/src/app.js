import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { getConfig } from './config/env.js';
import { checkDatabaseConnection } from './config/prisma.js';
import { createUserRepository } from './repositories/user.repository.js';
import { createMatchRepository } from './repositories/match.repository.js';
import { createBallRepository } from './repositories/ball.repository.js';
import { createAuthService } from './services/auth.service.js';
import { createHealthService } from './services/health.service.js';
import { createMatchService } from './services/match.service.js';
import { createAuthController } from './controllers/auth.controller.js';
import { createHealthController } from './controllers/health.controller.js';
import { createMatchController } from './controllers/match.controller.js';
import { createAuthenticateMiddleware } from './middleware/auth.middleware.js';
import { createRateLimiter } from './middleware/rateLimit.middleware.js';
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
  const checkDatabase = overrides.checkDatabase || checkDatabaseConnection;

  const healthService = createHealthService({ checkDatabase });
  const authService = createAuthService({ userRepository, config });
  const matchService = createMatchService({
    matchRepository,
    ballRepository,
    simulatorRegistry: overrides.simulatorRegistry || null,
  });

  const healthController = createHealthController({ healthService });
  const authController = createAuthController({ authService });
  const matchController = createMatchController({ matchService });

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
      authenticate,
      authRateLimiter,
    }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler({ isProduction: config.isProduction }));

  return app;
}
