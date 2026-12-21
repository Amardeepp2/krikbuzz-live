# Krikbuzz Live

Production-quality real-time cricket match centre.

> **Current status:** Stage 1 (Project foundation, PostgreSQL schema, migrations, seed process, authentication, health & match endpoints). Stages 2–7 will be implemented incrementally.

## Monorepo Structure
```
krikbuzz-live/
  client/          # React 19 + Vite + Tailwind CSS v4 frontend
  server/          # Express 5 + Prisma ORM + PostgreSQL backend
    prisma/        # Schema, committed SQL migrations, idempotent seed
    src/           # config, controllers, middleware, repositories, routes, services, utils, validators
    tests/         # Vitest unit/contract & PostgreSQL integration tests
  docs/            # SPEC, ARCHITECTURE, API, DATABASE, SCALABILITY, AI_DESIGN
  .env.example     # Template for required environment variables
```

## Setup

### 1. Configure Environment Variables
Copy `.env.example` to `.env` in the repository root and set:
- `DATABASE_URL` (PostgreSQL connection string)
- `JWT_SECRET` (random string >= 32 chars)
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` (used only by `db:seed`)

Never commit `.env`.

### 2. Install Dependencies
```powershell
npm install
```

### 3. Generate Prisma Client, Migrate & Seed
```powershell
npm run db:generate
npm run db:migrate:deploy
npm run db:seed
```

### 4. Run Tests
```powershell
npm test                  # Unit & API contract tests (no live DB required)
npm run test:integration  # Real PostgreSQL integration tests (requires DATABASE_URL)
```

### 5. Run Development Servers
```powershell
npm run dev:server        # Starts backend on http://localhost:3001
npm run dev:client        # Starts frontend on http://localhost:5173
```

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [API Reference](docs/API.md)
- [Database Design](docs/DATABASE.md)
- [Scalability Outline](docs/SCALABILITY.md)
- [AI Design Outline](docs/AI_DESIGN.md)
