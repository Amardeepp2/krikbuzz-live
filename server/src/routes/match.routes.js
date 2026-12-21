import { Router } from 'express';
import { requireRole } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  listBallsSchema,
  matchIdParamSchema,
  simulateActionSchema,
} from '../validators/match.validators.js';
import { createPredictionSchema } from '../validators/prediction.validators.js';
import {
  askMatchSchema,
  createChatMessageSchema,
  listChatMessagesSchema,
} from '../validators/chat.validators.js';

export function createMatchRouter({
  matchController,
  predictionController,
  chatController,
  askController,
  chatRateLimiter,
  authenticate,
}) {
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

  // Stage 4: Predictions & Leaderboard
  router.post(
    '/:id/predictions',
    authenticate,
    validate(createPredictionSchema),
    predictionController.create,
  );
  router.get(
    '/:id/predictions/me',
    authenticate,
    validate(matchIdParamSchema),
    predictionController.myPredictions,
  );
  router.get(
    '/:id/leaderboard',
    validate(matchIdParamSchema),
    predictionController.leaderboard,
  );

  // Stage 5: Fan Chat & Grounded Ask the Match
  router.get(
    '/:id/chat',
    validate(listChatMessagesSchema),
    chatController.list,
  );
  router.post(
    '/:id/chat',
    authenticate,
    chatRateLimiter,
    validate(createChatMessageSchema),
    chatController.post,
  );
  router.post(
    '/:id/ask',
    validate(askMatchSchema),
    askController.ask,
  );

  return router;
}
