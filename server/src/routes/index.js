import { Router } from 'express';
import { createAuthRouter } from './auth.routes.js';
import { createHealthRouter } from './health.routes.js';
import { createMatchRouter } from './match.routes.js';

export function createApiRouter({
  healthController,
  authController,
  matchController,
  predictionController,
  chatController,
  askController,
  chatRateLimiter,
  authenticate,
  authRateLimiter,
}) {
  const router = Router();

  router.use('/health', createHealthRouter({ healthController }));
  router.use(
    '/auth',
    createAuthRouter({ authController, authenticate, authRateLimiter }),
  );
  router.use(
    '/matches',
    createMatchRouter({
      matchController,
      predictionController,
      chatController,
      askController,
      chatRateLimiter,
      authenticate,
    }),
  );

  return router;
}
