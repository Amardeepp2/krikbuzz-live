import { conflict, notFound, unauthorized } from '../utils/errors.js';
import { signAccessToken } from '../utils/jwt.js';
import { dummyPasswordVerify, hashPassword, verifyPassword } from '../utils/password.js';
import { serializeUser } from '../utils/serializers.js';

function isUniqueConstraintError(err) {
  return err && (err.code === 'P2002' || err?.meta?.target?.includes?.('email'));
}

export function createAuthService({ userRepository, config }) {
  return {
    async signup({ name, email, password }) {
      const normalizedEmail = email.trim().toLowerCase();

      const existing = await userRepository.findByEmail(normalizedEmail);
      if (existing) {
        throw conflict('An account with this email already exists');
      }

      const passwordHash = await hashPassword(password, config.bcryptRounds);

      let user;
      try {
        // Public signup ALWAYS assigns FAN role regardless of request payload.
        user = await userRepository.create({
          name: name.trim(),
          email: normalizedEmail,
          passwordHash,
          role: 'FAN',
        });
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          throw conflict('An account with this email already exists');
        }
        throw err;
      }

      const token = signAccessToken(user, {
        secret: config.jwtSecret,
        expiresIn: config.jwtExpiresIn,
      });

      return {
        token,
        user: serializeUser(user),
      };
    },

    async login({ email, password }) {
      const normalizedEmail = email.trim().toLowerCase();
      const user = await userRepository.findByEmail(normalizedEmail);

      if (!user) {
        await dummyPasswordVerify(password);
        throw unauthorized('Invalid email or password');
      }

      const passwordMatches = await verifyPassword(password, user.passwordHash);
      if (!passwordMatches) {
        throw unauthorized('Invalid email or password');
      }

      const token = signAccessToken(user, {
        secret: config.jwtSecret,
        expiresIn: config.jwtExpiresIn,
      });

      return {
        token,
        user: serializeUser(user),
      };
    },

    async getProfile(userId) {
      const user = await userRepository.findById(userId);
      if (!user) {
        throw notFound('User not found');
      }
      return serializeUser(user);
    },
  };
}
