import { z } from 'zod';

const matchIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid match ID');

export const createChatMessageSchema = z.object({
  params: z.object({ id: matchIdSchema }),
  body: z.object({
    text: z
      .string({ required_error: 'Message text is required' })
      .trim()
      .min(1, 'Message cannot be empty')
      .max(500, 'Message must be at most 500 characters'),
  }),
});

export const listChatMessagesSchema = z.object({
  params: z.object({ id: matchIdSchema }),
  query: z.object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    before: z.string().datetime().optional(),
  }),
});

export const askMatchSchema = z.object({
  params: z.object({ id: matchIdSchema }),
  body: z.object({
    question: z
      .string({ required_error: 'Question is required' })
      .trim()
      .min(2, 'Question is too short')
      .max(300, 'Question must be at most 300 characters'),
  }),
});
