import jwt from 'jsonwebtoken';

/**
 * Sign a JWT access token with minimal, non-sensitive claims.
 */
export function signAccessToken(user, { secret, expiresIn }) {
  const payload = {
    sub: user.id,
    role: String(user.role).toLowerCase(),
    email: user.email,
  };

  return jwt.sign(payload, secret, {
    algorithm: 'HS256',
    expiresIn,
  });
}

/**
 * Verify and decode a JWT access token.
 * Restricts algorithms explicitly to prevent algorithm-confusion attacks.
 */
export function verifyAccessToken(token, secret) {
  return jwt.verify(token, secret, {
    algorithms: ['HS256'],
  });
}
