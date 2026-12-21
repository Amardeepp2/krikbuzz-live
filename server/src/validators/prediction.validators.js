import { z } from 'zod';
import { PREDICTION_BUCKETS } from '../services/prediction.rules.js';

export const createPredictionSchema = z.object({
  params: z.object({
    id: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid match ID'),
  }),
  body: z.object({
    innings: z.coerce.number().int().refine((v) => v === 1 || v === 2, {
      message: 'Innings must be 1 or 2',
    }),
    over: z.coerce.number().int().min(1, 'Over must be at least 1').max(100, 'Invalid over number'),
    bucket: z.enum(PREDICTION_BUCKETS, {
      errorMap: () => ({ message: `Bucket must be one of: ${PREDICTION_BUCKETS.join(', ')}` }),
    }),
  }),
});
