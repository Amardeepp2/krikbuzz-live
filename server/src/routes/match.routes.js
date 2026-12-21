import { Router } from 'express';
import { validate } from '../middleware/validate.middleware.js';
import { listBallsSchema, matchIdParamSchema } from '../validators/match.validators.js';

export function createMatchRouter({ matchController }) {
  const router = Router();

  router.get('/', matchController.list);
  router.get('/:id', validate(matchIdParamSchema), matchController.getById);
  router.get('/:id/balls', validate(listBallsSchema), matchController.getBalls);

  return router;
}
