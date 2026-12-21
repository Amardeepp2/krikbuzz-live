export class AppError extends Error {
  constructor(statusCode, code, message, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

export function badRequest(message, details) {
  return new AppError(400, 'BAD_REQUEST', message, details);
}

export function unauthorized(message = 'Authentication required') {
  return new AppError(401, 'UNAUTHORIZED', message);
}

export function forbidden(message = 'Insufficient permissions') {
  return new AppError(403, 'FORBIDDEN', message);
}

export function notFound(message = 'Resource not found') {
  return new AppError(404, 'NOT_FOUND', message);
}

export function conflict(message = 'Resource already exists') {
  return new AppError(409, 'CONFLICT', message);
}

export function validationError(message = 'Validation failed', details) {
  return new AppError(400, 'VALIDATION_ERROR', message, details);
}

export function tooManyRequests(message = 'Too many requests, please try again later') {
  return new AppError(429, 'RATE_LIMITED', message);
}
