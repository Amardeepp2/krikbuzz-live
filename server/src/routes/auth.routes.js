import { Router } from 'express';
import { validate } from '../middleware/validate.middleware.js';
import { loginSchema, signupSchema } from '../validators/auth.validators.js';

export function createAuthRouter({ authController, authenticate, authRateLimiter }) {
  const router = Router();

  router.post('/signup', authRateLimiter, validate(signupSchema), authController.signup);
  router.post('/login', authRateLimiter, validate(loginSchema), authController.login);
  router.get('/me', authenticate, authController.me);

  return router;
}
