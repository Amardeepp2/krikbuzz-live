import { describe, expect, it } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createApp } from '../../src/app.js';
import { createAuthenticateMiddleware, requireRole } from '../../src/middleware/auth.middleware.js';
import { createErrorHandler } from '../../src/middleware/error.middleware.js';
import { hashPassword } from '../../src/utils/password.js';
import { verifyAccessToken } from '../../src/utils/jwt.js';
import {
  createInMemoryUserRepository,
  createTestConfig,
} from '../helpers/inMemoryRepos.js';

function buildTestApp(overrides = {}) {
  const config = createTestConfig(overrides.config);
  const userRepository = overrides.userRepository || createInMemoryUserRepository();
  const app = createApp({
    config,
    userRepository,
    checkDatabase: async () => ({ connected: true }),
  });
  return { app, userRepository, config };
}

describe('Authentication API', () => {
  it('signs up a new fan and returns JWT + sanitized user', async () => {
    const { app, userRepository, config } = buildTestApp();

    const res = await request(app).post('/api/auth/signup').send({
      name: 'Rohit Fan',
      email: 'Fan@Example.com',
      password: 'secure-password-123',
    });

    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toMatchObject({
      name: 'Rohit Fan',
      email: 'fan@example.com',
      role: 'fan',
    });
    expect(res.body.user.passwordHash).toBeUndefined();

    // Verify stored password is a bcrypt hash, never plaintext
    const stored = await userRepository.findByEmail('fan@example.com');
    expect(stored.passwordHash).not.toBe('secure-password-123');
    expect(stored.passwordHash.startsWith('$2')).toBe(true);

    // Verify JWT payload claims
    const decoded = verifyAccessToken(res.body.token, config.jwtSecret);
    expect(decoded.sub).toBe(res.body.user.id);
    expect(decoded.role).toBe('fan');
  });

  it('prevents clients from escalating role to ADMIN during signup', async () => {
    const { app, userRepository } = buildTestApp();

    const res = await request(app).post('/api/auth/signup').send({
      name: 'Sneaky User',
      email: 'sneaky@example.com',
      password: 'secure-password-123',
      role: 'ADMIN',
    });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('fan');
    const stored = await userRepository.findByEmail('sneaky@example.com');
    expect(stored.role).toBe('FAN');
  });

  it('rejects duplicate email signup with 409', async () => {
    const { app } = buildTestApp();

    await request(app).post('/api/auth/signup').send({
      name: 'First Fan',
      email: 'dup@example.com',
      password: 'secure-password-123',
    });

    const dup = await request(app).post('/api/auth/signup').send({
      name: 'Second Fan',
      email: 'DUP@example.com',
      password: 'another-password-123',
    });

    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('CONFLICT');
  });

  it('rejects invalid signup input with 400 validation error', async () => {
    const { app } = buildTestApp();

    const res = await request(app).post('/api/auth/signup').send({
      name: 'A',
      email: 'not-an-email',
      password: 'short',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.error.details)).toBe(true);
    expect(res.body.error.details.length).toBeGreaterThanOrEqual(3);
  });

  it('logs in with valid credentials', async () => {
    const passwordHash = await hashPassword('correct-password-123', 10);
    const userRepository = createInMemoryUserRepository([
      {
        id: 'user-1',
        name: 'Match Fan',
        email: 'fan@example.com',
        passwordHash,
        role: 'FAN',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    const { app } = buildTestApp({ userRepository });

    const res = await request(app).post('/api/auth/login').send({
      email: 'fan@example.com',
      password: 'correct-password-123',
    });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toEqual({
      id: 'user-1',
      name: 'Match Fan',
      email: 'fan@example.com',
      role: 'fan',
    });
  });

  it('rejects wrong password with 401 and generic error message', async () => {
    const passwordHash = await hashPassword('correct-password-123', 10);
    const userRepository = createInMemoryUserRepository([
      {
        id: 'user-1',
        name: 'Match Fan',
        email: 'fan@example.com',
        passwordHash,
        role: 'FAN',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    const { app } = buildTestApp({ userRepository });

    const wrongPwd = await request(app).post('/api/auth/login').send({
      email: 'fan@example.com',
      password: 'wrong-password',
    });
    const unknownEmail = await request(app).post('/api/auth/login').send({
      email: 'missing@example.com',
      password: 'wrong-password',
    });

    expect(wrongPwd.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPwd.body.error.message).toBe(unknownEmail.body.error.message);
  });

  it('returns current user on GET /api/auth/me with valid Bearer token', async () => {
    const { app } = buildTestApp();

    const signup = await request(app).post('/api/auth/signup').send({
      name: 'Me Tester',
      email: 'me@example.com',
      password: 'secure-password-123',
    });

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${signup.body.token}`);

    expect(me.status).toBe(200);
    expect(me.body.user).toEqual(signup.body.user);
  });

  it('rejects GET /api/auth/me without or with malformed token', async () => {
    const { app } = buildTestApp();

    const missing = await request(app).get('/api/auth/me');
    const badToken = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not.a.valid.jwt');

    expect(missing.status).toBe(401);
    expect(badToken.status).toBe(401);
  });

  it('blocks FAN from admin-only route and allows ADMIN', async () => {
    const config = createTestConfig();
    const userRepository = createInMemoryUserRepository();
    const mainApp = createApp({ config, userRepository });

    const fanSignup = await request(mainApp).post('/api/auth/signup').send({
      name: 'Regular Fan',
      email: 'regular@example.com',
      password: 'secure-password-123',
    });

    const adminHash = await hashPassword('admin-password-123', 10);
    await userRepository.create({
      name: 'Match Admin',
      email: 'admin@example.com',
      passwordHash: adminHash,
      role: 'ADMIN',
    });

    const adminLogin = await request(mainApp).post('/api/auth/login').send({
      email: 'admin@example.com',
      password: 'admin-password-123',
    });

    // Mount a minimal admin-protected route to test requireRole('admin') middleware
    const guardApp = express();
    const authenticate = createAuthenticateMiddleware({
      jwtSecret: config.jwtSecret,
      userRepository,
    });
    guardApp.post('/admin-only', authenticate, requireRole('admin'), (_req, res) => {
      res.status(200).json({ ok: true });
    });
    guardApp.use(createErrorHandler());

    const fanAttempt = await request(guardApp)
      .post('/admin-only')
      .set('Authorization', `Bearer ${fanSignup.body.token}`);
    expect(fanAttempt.status).toBe(403);
    expect(fanAttempt.body.error.code).toBe('FORBIDDEN');

    const adminAttempt = await request(guardApp)
      .post('/admin-only')
      .set('Authorization', `Bearer ${adminLogin.body.token}`);
    expect(adminAttempt.status).toBe(200);
    expect(adminAttempt.body.ok).toBe(true);
  });
});
