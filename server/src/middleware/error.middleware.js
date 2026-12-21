import { logger } from '../config/logger.js';
import { AppError, notFound } from '../utils/errors.js';

export function notFoundHandler(req, _res, next) {
  next(notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

export function createErrorHandler({ isProduction = false } = {}) {
  return function errorHandler(err, req, res, _next) {
    if (err instanceof AppError) {
      const payload = {
        error: {
          code: err.code,
          message: err.message,
        },
      };
      if (err.details !== undefined) {
        payload.error.details = err.details;
      }
      return res.status(err.statusCode).json(payload);
    }

    // Handle malformed JSON bodies cleanly from express.json()
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({
        error: {
          code: 'INVALID_JSON',
          message: 'Malformed JSON request body',
        },
      });
    }

    // Handle oversized request payloads cleanly
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request body exceeds allowed size limit',
        },
      });
    }

    logger.error('Unhandled request error', {
      method: req.method,
      path: req.originalUrl,
      message: err?.message,
      stack: isProduction ? undefined : err?.stack,
    });

    return res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
      },
    });
  };
}
