import { forbidden, unauthorized } from '../utils/errors.js';
import { verifyAccessToken } from '../utils/jwt.js';

/**
 * Extract and verify Bearer JWT token from Authorization header.
 * Attaches sanitized user context to req.user.
 */
export function createAuthenticateMiddleware({ jwtSecret, userRepository }) {
  return async function authenticate(req, _res, next) {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw unauthorized('Missing or malformed Authorization header');
      }

      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        throw unauthorized('Missing access token');
      }

      let payload;
      try {
        payload = verifyAccessToken(token, jwtSecret);
      } catch {
        throw unauthorized('Invalid or expired access token');
      }

      if (!payload?.sub) {
        throw unauthorized('Invalid access token payload');
      }

      // Verify user still exists and always trust database role over token claim.
      const user = await userRepository.findById(payload.sub);
      if (!user) {
        throw unauthorized('Account no longer exists');
      }

      req.user = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: String(user.role).toLowerCase(),
      };

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Enforce role-based authorization on protected endpoints.
 * Example: requireRole('admin')
 */
export function requireRole(...allowedRoles) {
  const normalizedAllowed = new Set(allowedRoles.map((role) => String(role).toLowerCase()));

  return function roleGuard(req, _res, next) {
    if (!req.user) {
      return next(unauthorized('Authentication required'));
    }

    const userRole = String(req.user.role).toLowerCase();
    if (!normalizedAllowed.has(userRole)) {
      return next(forbidden('You do not have permission to perform this action'));
    }

    return next();
  };
}
