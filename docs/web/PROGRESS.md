# Web App Progress

## Where I am
Part: 4 - App frame and UI kit
Task: 2 of 4 (Deliverable 2 - Application Shell and Navigation)
Status: completed (awaiting review before Deliverable 3)
Git branch: web-development

NEXT STEP: Begin Part 4 Deliverable 3: implement core shared UI components (`PageHeader`, `PermissionGate`, `MoneyText`, `DateText`, `StatusBadge`, `EmptyState`, `ErrorState`, `ConfirmDialog`).

## Parts

| Part | Name | Status | Notes |
|---|---|---|---|
| 1 | Set up the project | completed | Created docs/web, scaffolded apps/web, configured .env.example & .gitignore, updated README.md; verified typecheck, lint, test, build |
| 2 | Learn the real API | completed | Audited all 172 backend operations across 144 route files, 18 validators, 19 services, 15 API docs, baseline RBAC SQL, and docs/openapi.yaml; created docs/web/API_NOTES.md |
| 3 | Sign in | completed | Implemented server API client, httpOnly cookie session/rotation, BFF & proxy routes, split-screen /login UI, /forgot-password flow, protected / guard, and 16 passing unit tests |
| 4 | App frame and UI kit | in progress | Deliverables 1–2 done (`DESIGN.md`, CSS tokens, navigation config, 240px sidebar, 64px top bar, mobile drawer, 21 placeholder routes, and 23 passing unit tests); next: shared UI components |
| 5 | Members | not started | |
| 6 | Plans and memberships | not started | |
| 7 | Payments and receipts | not started | |
| 8 | Attendance and QR | not started | |
| 9 | Finance and expenses | not started | |
| 10 | Dashboard and notifications | not started | |
| 11 | Trainers and exercise library | not started | |
| 12 | Workout plans and assignments | not started | |
| 13 | Progress and workout history | not started | |
| 14 | Reports and exports | not started | |
| 15 | Member import | not started | |
| 16 | Staff, permissions, settings, activity log | not started | |
| 17 | Member web portal and QR page | not started | |
| 18 | Hardening | not started | |
| 19 | Go live and demo pack | not started | |

## Decisions
- API runs on port 4000.
- Web app runs on port 3000.
- English first; all text in src/messages/en.ts.
- Backend belongs to the partner and must never be modified by the web agent.
- Use Antigravity as the primary development tool.
- All Git commits and pushes are performed manually by the project owner.
- Working on Git branch `web-development`.
- `apps/web/.env.example` defines server-side `API_BASE_URL=http://localhost:4000/api/v1` and `SESSION_COOKIE_SECURE=false` (browser code does not call the API directly).
- Backend uses `{ success, message, data }` / `{ success, message, error: { code, details } }`, returns HTTP `400 VALIDATION_ERROR` (never `422`), uses `limit` (and `page_size` only on select endpoints), serializes `BigInt`/`Decimal` as strings, and binds access JWT `sid` to active `refresh_tokens` rows.
- `apps/api` routes use `/auth/me`, `/auth/sessions`, `/auth/password-reset/*`, `/auth/change-password`, `/memberships/me`, `/payments/me`, `/attendance/me`, `/plans*`, `/refunds`, and `/attendance/qr-checkin` rather than OpenAPI's alternate paths.
- Web authentication stores `gms_web_access`, `gms_web_refresh`, and `gms_web_remember` in `httpOnly` cookies (`SameSite=Lax`, `Secure` controlled by `SESSION_COOKIE_SECURE`); browser code talks only to `/api/auth/*` and `/api/proxy/*`, and never sees raw JWTs.
- Remember me toggles persistent `maxAge` vs session cookie lifetime on web cookies without sending a non-existent `rememberMe` field to the backend.
- Visual auth icons use inline SVGs in `src/components/auth/AuthIcons.tsx` instead of installing extra packages without approval.
- Light and dark theme CSS tokens (`--gms-*`) and Tailwind v4 `@theme inline` / `@custom-variant dark` live in `apps/web/src/app/globals.css` and `docs/web/DESIGN.md`; `equipment.manage` is omitted from navigation until backend `/equipment` routes exist.

## Completed setup tasks (Part 1)
- Created `docs/web/AGENT_RULES.md`, `docs/web/PROGRESS.md`, and `docs/web/BACKEND_ISSUES.md`.
- Scaffolded `apps/web` using Next.js `16.4.6`, React `19.3.0`, strict TypeScript, App Router, Tailwind CSS v4, ESLint, `src/` directory, and Vitest.
- Created starter copy in `apps/web/src/messages/en.ts` and minimal starter homepage in `apps/web/src/app/page.tsx`.
- Configured `apps/web/.env.example` (`API_BASE_URL=http://localhost:4000/api/v1`, `SESSION_COOKIE_SECURE=false`) and verified `apps/web/.env.local` is ignored by Git.
- Updated root `README.md` with project overview, structure, prerequisites, Docker PostgreSQL setup, simultaneous API (port 4000) and Web (port 3000) startup, and verification commands.

## Latest verification results (`apps/web`)
- `npm run typecheck` (`tsc --noEmit`): passed (`npx next typegen` regenerated route types).
- `npm run lint` (`eslint`): passed (`0` errors; `1` pre-existing unused-import warning in `SignInForm.tsx`).
- `npm test` (`vitest run`): passed (`5` test files, `23` tests passed: `messages.test.ts`, `auth-validation.test.ts`, `auth-session.test.ts`, `auth-ui.test.tsx`, `shell-navigation.test.tsx`).
- `npm run build` (`next build`): passed (Next.js `16.4.6` Turbopack; all 21 authenticated shell routes, `/login`, `/forgot-password`, `/api/auth/*`, `/api/proxy/[...path]`, `/_not-found` built).
- Focused runtime verification against local `http://localhost:3000` and `http://localhost:4000`: verified `GET /` redirects unauthenticated (`307 -> /login`), `/login` (`200`) and `/forgot-password` (`200`) render without leaking `localhost:4000`, `POST /api/auth/logout` clears `httpOnly` `SameSite=Lax` cookies (`Max-Age=0`), and `/api/proxy/[...path]` normalizes non-JSON backend `500` HTML responses into JSON `INTERNAL_ERROR`.

## Completed API discovery tasks (Part 2)
- Audited all 172 backend HTTP operations across 144 route handlers under `apps/api/src/app/api/v1/**`, 18 validators, 19 services, core `src/lib/**` helpers, `src/proxy.ts`, `prisma/schema.prisma`, `prisma/migrations/20261204000000_baseline/migration.sql`, all 15 `apps/api/docs/*.md` files, and `docs/openapi.yaml`.
- Created comprehensive `docs/web/API_NOTES.md` documenting base URL, CORS/session-binding auth, envelopes, error/status codes, pagination rules, `BigInt`/`Decimal`/money types, the 28-permission RBAC matrix, all module endpoints, OpenAPI discrepancies, and deferred/unimplemented endpoints.

## Completed sign-in and session tasks (Part 3)
- Implemented server-side API client and error normalization in `apps/web/src/lib/api/` (`config.ts`, `types.ts`, `errors.ts`, `client.ts`).
- Implemented `httpOnly` cookie session management, refresh-token rotation, logout cleanup, and Server Component guards (`getSession`, `requireAuthSession`, `hasPermission`) in `apps/web/src/lib/auth/` (`cookies.ts`, `session.ts`, `validation.ts`).
- Added BFF routes (`/api/auth/login`, `/api/auth/refresh`, `/api/auth/logout`, `/api/auth/me`, `/api/auth/password-reset/request`, `/api/auth/password-reset/confirm`) and authenticated `/api/proxy/[...path]` (with non-JSON upstream error normalization).
- Added centralized copy/error strings in `apps/web/src/messages/en.ts` and built responsive split-screen `/login`, `/forgot-password`, and protected `/` landing shell with zero external images or extra packages.

## Completed app frame and UI kit tasks (Part 4)
- Deliverable 1: Created `docs/web/DESIGN.md` documenting light/dark palette tokens, typography, layout spacing, borders/radii/shadows, verified permission-mapped navigation groups, and shared UI component contracts.
- Deliverable 1: Added `--gms-*` CSS design tokens (`:root`, `.dark` / `[data-theme="dark"]`, `@media (prefers-color-scheme: dark)`), `@custom-variant dark`, and `@theme inline` utilities to `apps/web/src/app/globals.css` while preserving `.gms-navy-panel` and `.gms-dot-matrix`.
- Deliverable 2: Created single-source permission-filtered navigation config (`src/config/navigation.ts`), client-safe permission helpers (`src/lib/auth/permissions.ts`), shell copy (`src/messages/en.ts`), responsive 240px navy sidebar with `"Stronger Together"` card, 64px top bar (search, theme toggle, notification bell, initials profile menu), mobile drawer (`src/components/shell/*`), `(app)/layout.tsx`, and 21 placeholder routes. Added 7 unit tests in `tests/unit/shell-navigation.test.tsx`.

## Half-done work
- Part 4 Deliverables 3–4 remaining: shared UI components (`DataTable`, `MoneyText`, `DateText`, `StatusBadge`, `ConfirmDialog`, `FileUpload`, `PermissionGate`, `PageHeader`, `EmptyState`, `ErrorState`), API hooks, `/dev/components`, and unit tests.
- Live DB-backed sign-in (`200`), protected session refresh/revocation, and interactive Chrome UI inspection remain blocked until `apps/api` generates its Prisma client (`npx prisma generate`), at least one test user exists in `gym_management.users` (currently `0` rows), and Chrome remote debugging (`DevToolsActivePort`) is enabled.

## Backend problems waiting for the partner
See docs/web/BACKEND_ISSUES.md.
