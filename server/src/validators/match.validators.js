import { z } from 'zod';

export const matchIdParamSchema = z.object({
  params: z.object({
    id: z
      .string()
      .trim()
      .min(1, 'Match ID is required')
      .max(64, 'Match ID is too long')
      .regex(/^[a-zA-Z0-9_-]+$/, 'Match ID contains invalid characters'),
  }),
});

export const listBallsSchema = z.object({
  params: z.object({
    id: z
      .string()
      .trim()
      .min(1, 'Match ID is required')
      .max(64, 'Match ID is too long')
      .regex(/^[a-zA-Z0-9_-]+$/, 'Match ID contains invalid characters'),
  }),
  query: z.object({
    since: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(500).default(100),
  }),
});

export const simulateActionSchema = z.object({
  params: z.object({
    id: z
      .string()
      .trim()
      .min(1, 'Match ID is required')
      .max(64, 'Match ID is too long')
      .regex(/^[a-zA-Z0-9_-]+$/, 'Match ID contains invalid characters'),
  }),
  body: z.object({
    action: z.enum(['start', 'pause', 'resume'], {
      required_error: 'Action is required',
      invalid_type_error: 'Action must be one of: start, pause, resume',
    }),
  }),
});
