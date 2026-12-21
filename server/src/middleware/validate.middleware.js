import { validationError } from '../utils/errors.js';

/**
 * Validate req.body, req.params, and req.query using a Zod schema.
 * Stores validated copies on req.validated (and updates req.body directly).
 */
export function validate(schema) {
  return function validationMiddleware(req, _res, next) {
    const result = schema.safeParse({
      body: req.body,
      params: req.params,
      query: req.query,
    });

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      }));
      return next(validationError('Invalid request data', details));
    }

    req.validated = result.data;
    if (result.data.body !== undefined) {
      req.body = result.data.body;
    }
    return next();
  };
}
