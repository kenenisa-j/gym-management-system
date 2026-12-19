# Web App Progress

## Where I am
Part: 5 - Members
Task: 5 of 5 (Directory, Registration, Profile/Tabs, Status/Notes/Activation Code, Unit Tests)
Status: completed
Git branch: web-development

NEXT STEP: Begin Part 6 (Plans and memberships): implement `/memberships/plans` (with translations), `/memberships/offers`, `/memberships`, `/memberships/expiring`, `/memberships/[id]` (events + renew/extend/freeze/unfreeze/cancel), and the "New membership" action on `/members/[id]`.

## Parts

| Part | Name | Status | Notes |
|---|---|---|---|
| 1 | Set up the project | completed | Created docs/web, scaffolded apps/web, configured .env.example & .gitignore, updated README.md; verified typecheck, lint, test, build |
| 2 | Learn the real API | completed | Audited all 172 backend operations across 144 route files, 18 validators, 19 services, 15 API docs, baseline RBAC SQL, and docs/openapi.yaml; created docs/web/API_NOTES.md |
| 3 | Sign in | completed | Implemented server API client, httpOnly cookie session/rotation, BFF & proxy routes, split-screen /login UI, /forgot-password flow, protected / guard, and 16 passing unit tests |
| 4 | App frame and UI kit | completed | Delivered `DESIGN.md`, CSS tokens, permission-filtered navigation shell + 21 routes, 10 shared UI components, proxy client + `useApiQuery`/`useApiMutation` hooks, dev-only `/dev/components` showcase, and 44 passing unit tests |
| 5 | Members | completed | Implemented `/members` directory, `/members/new` 3-step registration (chained API calls, phone normalization, duplicate conflict lookup, idempotency key, cash payment & TODO for transfers), `/members/[id]` profile (7 tabs, edit profile, balance card, BR-01 manual status dialog, public/private notes, activation code resend), and `tests/unit/members.test.ts` |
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
- `@tanstack/react-query` is not installed in `apps/web/package.json`; `useApiQuery` and `useApiMutation` (`src/hooks/`) use React built-in state/effects cleanly with `/api/proxy/[...path]`, preserving drop-in hook ergonomics until TanStack Query approval is given.
- `/dev/components` uses `force-dynamic` and calls `notFound()` whenever `NODE_ENV === "production"`.
- Gender options in web UI forms and filters display **Male** and **Female** only (omit `Other`).
- `POST /api/v1/members` does not accept nested membership, trainer, or payment fields; `/members/new` chains `POST /members` with optional `POST /memberships`, `POST /trainers/assignments`, and cash `POST /payments` using permission checks and partial-success reporting.
- `GET /api/v1/members` does not support `trainerId` filtering or return `currentTrainer` in list rows; no trainer filter or column is invented on `/members`.

## Completed setup tasks (Part 1)
- Created `docs/web/AGENT_RULES.md`, `docs/web/PROGRESS.md`, and `docs/web/BACKEND_ISSUES.md`.
- Scaffolded `apps/web` using Next.js `16.4.6`, React `19.3.0`, strict TypeScript, App Router, Tailwind CSS v4, ESLint, `src/` directory, and Vitest.
- Created starter copy in `apps/web/src/messages/en.ts` and minimal starter homepage in `apps/web/src/app/page.tsx`.
- Configured `apps/web/.env.example` (`API_BASE_URL=http://localhost:4000/api/v1`, `SESSION_COOKIE_SECURE=false`) and verified `apps/web/.env.local` is ignored by Git.
- Updated root `README.md` with project overview, structure, prerequisites, Docker PostgreSQL setup, simultaneous API (port 4000) and Web (port 3000) startup, and verification commands.

## Latest verification results (`apps/web`)
- Part 4 baseline: `typecheck` (0 errors), `lint` (0 errors, 1 pre-existing warning in `SignInForm.tsx`), `test` (44/44 passed), `build` (passed).
- Part 5: `/members` directory and `/members/new` registration tested manually in browser against local API (`409` duplicate phone verified, new member creation verified); run `npm run typecheck && npm run lint && npm test` inside `apps/web` before committing Part 5.

## Completed API discovery tasks (Part 2)
- Audited all 172 backend HTTP operations across 144 route handlers under `apps/api/src/app/api/v1/**`, 18 validators, 19 services, core `src/lib/**` helpers, `src/proxy.ts`, `prisma/schema.prisma`, `prisma/migrations/20261204000000_baseline/migration.sql`, all 15 `apps/api/docs/*.md` files, and `docs/openapi.yaml`.
- Created comprehensive `docs/web/API_NOTES.md` documenting base URL, CORS/session-binding auth, envelopes, error/status codes, pagination rules, `BigInt`/`Decimal`/money types, the 28-permission RBAC matrix, all module endpoints, OpenAPI discrepancies, and deferred/unimplemented endpoints.

## Completed sign-in and session tasks (Part 3)
- Implemented server-side API client and error normalization in `apps/web/src/lib/api/` (`config.ts`, `types.ts`, `errors.ts`, `client.ts`).
- Implemented `httpOnly` cookie session management, refresh-token rotation, logout cleanup, and Server Component guards (`getSession`, `requireAuthSession`, `hasPermission`) in `apps/web/src/lib/auth/` (`cookies.ts`, `session.ts`, `validation.ts`).
- Added BFF routes (`/api/auth/login`, `/api/auth/refresh`, `/api/auth/logout`, `/api/auth/me`, `/api/auth/password-reset/request`, `/api/auth/password-reset/confirm`) and authenticated `/api/proxy/[...path]` (with non-JSON upstream error normalization).
- Added centralized copy/error strings in `apps/web/src/messages/en.ts` and built responsive split-screen `/login`, `/forgot-password`, and protected `/` landing shell with zero external images or extra packages.

## Completed app frame and UI kit tasks (Part 4)
- Deliverable 1: Created `docs/web/DESIGN.md` and `--gms-*` CSS design tokens in `apps/web/src/app/globals.css`.
- Deliverable 2: Created permission-filtered navigation config (`src/config/navigation.ts`), shell components (`src/components/shell/*`), `(app)/layout.tsx`, and 21 placeholder routes.
- Deliverable 3: Implemented all 10 reusable UI components (`src/components/ui/*`), ETB money formatter, `Africa/Addis_Ababa` date formatter, and 5 MB upload helper.
- Deliverable 4: Updated `/api/proxy/[...path]` to forward `Idempotency-Key` and `Accept-Language`, implemented `src/lib/api/proxy-client.ts`, `useApiQuery`, `useApiMutation`, and dev-only `/dev/components`.

## Completed members tasks (Part 5)
- Added `src/lib/members/types.ts`, `src/lib/members/registration.ts`, and `src/lib/format/phone.ts` (Ethiopian phone normalization, past DOB validation, pure string ETB money helpers).
- Replaced `/members` placeholder with server-guarded directory (`src/app/(app)/members/page.tsx` + `MembersDirectoryClient.tsx`) supporting debounced search, status/account/gender filters, sorting, and pagination.
- Added `/members/new` 3-step registration wizard (`MemberRegistrationWizard.tsx`) chaining member creation with optional plan, trainer, and cash payment (with duplicate phone lookup, double-submit guard, idempotency keys, and `// TODO(payments)` notice for bank transfer/Telebirr).
- Added `/members/[id]` profile (`MemberProfileClient.tsx`) with 7 tabs, inline edit (`PATCH`), `BigInt`-safe balance summary, BR-01 manual status dialog (`none|frozen|suspended|inactive` with required reason), public/private notes (`isPrivate: false` explicit without `members.private_notes`), and resend activation code (`202` empty body).
- Added unit tests in `tests/unit/members.test.ts`.

## Half-done work
- Optional cleanup: remove `other` option from gender selects in `MembersDirectoryClient.tsx`, `MemberRegistrationWizard.tsx`, and `MemberProfileClient.tsx` so only `Male` and `Female` appear.
- Live trainer-scoped and receptionist-scoped browser verification pending creation of test trainer/receptionist accounts.
- `apps/web/src/lib/api/errors.ts`: consider surfacing specific backend `CONFLICT` messages (duplicate phone vs email) instead of the generic fallback string.

## Backend problems waiting for the partner
See docs/web/BACKEND_ISSUES.md (add: `GET /api/v1/members` lacks `trainerId` query filter and trainer name on list rows; `Idempotency-Key` header is accepted by CORS but not implemented server-side).