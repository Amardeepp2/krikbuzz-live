import crypto from 'node:crypto';

/**
 * In-memory test doubles used strictly inside unit/contract tests so Stage 1
 * API behavior can be verified without requiring a live PostgreSQL instance.
 * Production code ALWAYS uses Prisma repositories backed by PostgreSQL.
 */
export function createTestConfig(overrides = {}) {
  return Object.freeze({
    nodeEnv: 'test',
    isProduction: false,
    isTest: true,
    port: 0,
    logLevel: 'error',
    databaseUrl: 'postgresql://test:test@localhost:5432/test',
    jwtSecret: 'test-only-jwt-secret-that-is-at-least-32-chars-long',
    jwtExpiresIn: '1h',
    bcryptRounds: 10,
    corsOrigins: ['http://localhost:5173'],
    demoMatchId: 'demo',
    authRateLimit: Object.freeze({ windowMs: 60_000, max: 100 }),
    apiRateLimit: Object.freeze({ windowMs: 60_000, max: 500 }),
    ...overrides,
  });
}

export function createInMemoryUserRepository(initialUsers = []) {
  const users = new Map();
  for (const user of initialUsers) {
    users.set(user.id, { ...user });
  }

  return {
    async findByEmail(email) {
      for (const user of users.values()) {
        if (user.email === email) return { ...user };
      }
      return null;
    },

    async findById(id) {
      const user = users.get(id);
      if (!user) return null;
      const { passwordHash: _omitted, ...safe } = user;
      return safe;
    },

    async create({ name, email, passwordHash, role = 'FAN' }) {
      for (const user of users.values()) {
        if (user.email === email) {
          const err = new Error('Unique constraint violation');
          err.code = 'P2002';
          err.meta = { target: ['email'] };
          throw err;
        }
      }
      const now = new Date();
      const record = {
        id: crypto.randomUUID(),
        name,
        email,
        passwordHash,
        role,
        createdAt: now,
        updatedAt: now,
      };
      users.set(record.id, record);
      const { passwordHash: _omitted, ...safe } = record;
      return safe;
    },

    _raw: users,
  };
}

export function createInMemoryMatchRepository(initialMatches = []) {
  const matches = new Map();
  for (const match of initialMatches) {
    matches.set(match.id, { ...match });
  }

  return {
    async findAll() {
      return [...matches.values()]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((m) => ({ ...m }));
    },

    async findById(id) {
      const match = matches.get(id);
      return match ? { ...match } : null;
    },

    async allocateNextSeq(matchId) {
      const match = matches.get(matchId);
      if (!match) {
        throw new Error(`Match ${matchId} not found`);
      }
      match.lastSeq += 1;
      return match.lastSeq;
    },
  };
}

export function createInMemoryBallRepository(initialBalls = []) {
  const balls = initialBalls.map((b) => ({ ...b }));

  return {
    async findSinceSeq(matchId, since = 0, limit = 100) {
      return balls
        .filter((b) => b.matchId === matchId && b.seq > since)
        .sort((a, b) => a.seq - b.seq)
        .slice(0, limit)
        .map((b) => ({ ...b }));
    },

    async findLatestByMatch(matchId) {
      const matchBalls = balls
        .filter((b) => b.matchId === matchId)
        .sort((a, b) => b.seq - a.seq);
      return matchBalls[0] ? { ...matchBalls[0] } : null;
    },

    async countByMatch(matchId) {
      return balls.filter((b) => b.matchId === matchId).length;
    },
  };
}
