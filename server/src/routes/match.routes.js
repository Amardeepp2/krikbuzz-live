import { Router } from 'express';
import { requireRole } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  listBallsSchema,
  matchIdParamSchema,
  simulateActionSchema,
} from '../validators/match.validators.js';

export function createMatchRouter({ matchController, authenticate }) {
  const router = Router();

  router.get('/', matchController.list);
  router.get('/:id', validate(matchIdParamSchema), matchController.getById);
  router.get('/:id/balls', validate(listBallsSchema), matchController.getBalls);
  router.get('/:id/scoreboard', validate(matchIdParamSchema), matchController.getScoreboard);
  router.post(
    '/:id/simulate',
    authenticate,
    requireRole('admin'),
    validate(simulateActionSchema),
    matchController.simulate,
  );

  return router;
}
