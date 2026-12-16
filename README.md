# Gym Management System

Full-stack Gym Management System monorepo consisting of a PostgreSQL 16 database, a Next.js backend API (`apps/api`), and a Next.js web frontend (`apps/web`).

## Repository Structure

```text
gym-management-system/
├── apps/
│   ├── api/                 # Backend REST API (Next.js 16 + Prisma 7)
│   └── web/                 # Web application (Next.js 16 App Router + Tailwind CSS v4)
├── docs/
│   ├── web/                 # Web app rules, progress tracker, and issue logs
│   ├── openapi.yaml         # OpenAPI 3.1.0 specification
│   └── API_COVERAGE_AUDIT.md
├── docker-compose.yml       # PostgreSQL 16 local database service
├── .gitignore
└── README.md
```

## Technology Stack

- **Database:** PostgreSQL 16 (`postgres:16` via Docker), Prisma 7 (`@prisma/client`, `@prisma/adapter-pg`, `pg`)
- **Backend API (`apps/api`):** Next.js 16.4.6, React 19.3.0, TypeScript 5, Zod 4, `pdfkit`, `exceljs`, ESLint 9, Vitest 3
- **Web App (`apps/web`):** Next.js 16.4.6 (App Router), React 19.3.0, TypeScript 5 (strict mode), Tailwind CSS 4 (`@tailwindcss/postcss`), ESLint 9, Vitest 3

## Prerequisites

- **Node.js** `20.9+` (verified with `v22.14.0`) and **npm**
- **Docker** and **Docker Compose** (for local PostgreSQL)

---

## 1. Start PostgreSQL (Docker)

From the repository root, start the PostgreSQL 16 container (`gms-postgres` on port `5436`):

```bash
docker compose up -d
```

Database connection details are defined in `docker-compose.yml` (database `gym_management` exposed on `localhost:5436`).

---

## 2. Environment Variable Setup

### Backend (`apps/api`)

Copy the example file and fill in local values (do not commit `.env`):

```bash
cp apps/api/.env.example apps/api/.env
```

Key settings in `apps/api/.env.example`:
- `DATABASE_URL` — PostgreSQL connection string targeting `localhost:5436/gym_management`
- `JWT_ACCESS_SECRET`, `AUTH_CODE_SECRET`, `QR_TOKEN_SECRET`, `FILE_SIGNING_SECRET`, `CRON_SECRET` — local random secrets
- `CORS_ALLOWED_ORIGINS=http://localhost:3000`

### Web App (`apps/web`)

Copy the example file to `.env.local` (`.env.local` is ignored by Git):

```bash
cp apps/web/.env.example apps/web/.env.local
```

`apps/web/.env.example` contains:

```env
API_BASE_URL=http://localhost:4000/api/v1
SESSION_COOKIE_SECURE=false
```

---

## 3. Installation

Install dependencies separately for each app:

```bash
# Backend API
cd apps/api
npm install

# Web App
cd ../web
npm install
```

---

## 4. Running Backend and Web Simultaneously

Open **two terminals** at the repository root.

### Terminal 1 — Backend API (Port 4000)

```bash
cd apps/api
npm run dev -- -p 4000
```

The API runs at `http://localhost:4000` (routes under `/api/v1`).

### Terminal 2 — Web Application (Port 3000)

```bash
cd apps/web
npm run dev
```

The web app runs at `http://localhost:3000`.

---

## 5. Verification Commands

### Web Application (`apps/web`)

Run inside `apps/web`:

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
npm test            # vitest run
npm run build       # next build
npm run start       # next start -p 3000 (after build)
```

### Backend API (`apps/api`)

Run inside `apps/api`:

```bash
npm run typecheck          # tsc --noEmit
npm run lint               # eslint
npm test                   # vitest run
npm run test:unit          # vitest run tests/unit
npm run test:integration   # vitest run --config vitest.integration.config.ts tests/integration
npm run build              # next build
```

> **Note:** Integration tests in `apps/api` require the isolated `gym_management_test` database and `apps/api/.env.test`. See `apps/api/docs/TESTING.md` before running `npm run test:integration`.
