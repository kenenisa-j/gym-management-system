# Backend API Reference Notes (`apps/api`)

**Source of Truth:** Verified directly against `apps/api/src/app/api/v1/**`, `apps/api/src/services/**`, `apps/api/src/validators/**`, `apps/api/src/lib/**`, `apps/api/src/proxy.ts`, `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261204000000_baseline/migration.sql`, `apps/api/docs/*.md`, and cross-checked against `docs/openapi.yaml` and `docs/API_COVERAGE_AUDIT.md`.

> **Verification Legend:**
> - **Confirmed (Implementation):** Directly verified in route handlers, validators, and services under `apps/api/src/`.
> - **Doc Discrepancy:** Behavior differs from `docs/openapi.yaml` or `apps/api/docs/*.md`.
> - **Deferred / Unimplemented:** Defined in `docs/openapi.yaml` or DB schema, but no route exists in `apps/api/src/app/api/v1/`.
> - **Runtime Note:** This audit is static (source & docs inspection). Live HTTP calls against port `4000` were not executed during this audit.

---

## 1. Base URL, CORS, Security & General Conventions

- **API Base URL (Local Dev):** `http://localhost:4000/api/v1` (configured in `apps/web/.env.example` as `API_BASE_URL`).
  - *Note:* `docs/openapi.yaml` lists `http://localhost:3000/api/v1` as its local server URL, whereas `apps/web` runs on `3000` and `apps/api` runs on `4000`.
- **Web App Proxy Rule (`docs/web/AGENT_RULES.md`):** Browser code in `apps/web` must **never** call `apps/api` directly; all calls go through `apps/web` server layer (`src/lib/api` + proxy route) with tokens in `httpOnly` cookies.
- **Timezone & Calendar Dates (`apps/api/src/lib/utils/date.ts`):**
  - Stored timestamps are UTC ISO-8601 strings; local gym day/calendar calculations use `Africa/Addis_Ababa` (`+03:00`).
  - Date-only fields use `YYYY-MM-DD`.
- **CORS & Security Headers (`apps/api/src/proxy.ts`, `lib/security/headers.ts`):**
  - Applies to `/api/:path*`.
  - Attaches `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY` (and HSTS in production over HTTPS).
  - If `Origin` header is present, it must match the request origin or `CORS_ALLOWED_ORIGINS` (exact origins; `*` wildcard is ignored). Unapproved origins receive `403 CORS_FORBIDDEN`.
  - Allowed CORS headers: `Authorization, Content-Type, Accept-Language, Idempotency-Key`.
  - Requests without `Origin` (e.g., Next.js server-to-server calls from `apps/web`) pass through normally.
- **`Idempotency-Key` Header:** **Not implemented** in any route, validator, or service (even though listed in `Access-Control-Allow-Headers` and `docs/openapi.yaml`).

---

## 2. Authentication, Sessions & Cookies

**Confirmed (Implementation):** `lib/auth/guards.ts`, `lib/auth/cookies.ts`, `lib/security/tokens.ts`, `services/auth.service.ts`

1. **Access Tokens (Bearer JWT):**
   - Sent via `Authorization: Bearer <accessToken>` header.
   - HS256 JWT containing `{ sub: userId, role: roleCode, sid: refreshTokenId, jti, iat, exp }`.
   - Default TTL: `900` seconds (15 minutes, configurable `JWT_ACCESS_TTL_SECONDS` between `60` and `86400`).
   - **Session Binding (`sid`):** `requireAuth()` requires `payload.sid` and queries PostgreSQL on **every protected request** to confirm:
     - `users` row exists (`401 UNAUTHORIZED` if missing),
     - `users.status === "active"` (`403 FORBIDDEN` if disabled),
     - `users.activated_at !== null` (`401 UNAUTHORIZED` if unactivated),
     - matching `refresh_tokens` row (`id = sid`, `user_id`, `revoked_at: null`, `expires_at > now()`) is still active (`401 SESSION_REVOKED` otherwise),
     - live `roles` + `role_permissions` loaded from DB.
2. **Refresh Tokens:**
   - 48-byte random opaque token (`base64url`), SHA-256 hashed in `refresh_tokens`, valid for **30 days** (`DEFAULT_REFRESH_TTL_DAYS`).
   - Returned in JSON (`data.refreshToken`) **and** set as cookie `gms_refresh_token` (`httpOnly: true`, `sameSite: "lax"`, `path: "/api/v1/auth"`, `secure: NODE_ENV === "production"`).
   - `POST /auth/refresh` and `POST /auth/logout` read `refreshToken` from JSON body first (if `Content-Type` includes `application/json` and non-empty), else fallback to `gms_refresh_token` cookie.
   - **Rotation & Reuse Detection:** `/auth/refresh` atomically revokes the presented token and creates a new session. Re-presenting an already-revoked refresh token revokes **all** active sessions for that user, logs `auth.refresh_reuse_detected`, and returns `401 TOKEN_REUSE_DETECTED`.
3. **Lockout & Rate Limiting:**
   - **Account Lockout:** 5 consecutive failed logins (`MAX_FAILED_LOGINS = 5`) lock the account for 15 minutes (`423 ACCOUNT_LOCKED`, `details: { lockedUntil }`).
   - **Process-local Rate Limiting (`lib/security/rate-limit.ts`):** Sliding-window in-memory store returning `429 RATE_LIMITED` with `details: { retryAfterSeconds }`.
4. **Activation & Password Reset Codes:**
   - 6-digit numeric codes stored HMAC-SHA256 hashed in `auth_codes`, valid 15 minutes, max 5 failed attempts (`429 AUTH_CODE_LOCKED`).
   - Request endpoints return `{ sent: true }` even if user does not exist (anti-enumeration). In non-production, if `AUTH_EXPOSE_DEBUG_CODES === "true"`, `{ sent: true, debugCode }` is returned.

---

## 3. Envelopes, Error Format & HTTP Status Codes

**Confirmed (Implementation):** `lib/http/response.ts`, `lib/errors/app-error.ts`, `lib/http/request.ts`

### Success Envelope
- `ok(data, message, status = 200)` / `created(data, message)` (`201`):
  ```json
  {
    "success": true,
    "message": "Operation successful",
    "data": { ... }
  }
  ```
- **Exceptions (non-standard responses):**
  - `GET /api/v1/health`: returns raw `{ success: true, message, version: "1.0", timestamp }` (no `data` wrapper).
  - `POST /api/v1/members/:id/activation-code`: returns HTTP `202` with `null` body.
  - Binary routes return raw file bytes with appropriate `Content-Type` (`GET /payments/:id/receipt`, `GET /files/:id/content`, `GET /imports/template`, `GET /reports/:report` for `csv`/`xlsx`/`pdf`).

### Error Envelope
```json
{
  "success": false,
  "message": "Human-readable error message",
  "error": {
    "code": "ERROR_CODE",
    "details": []
  }
}
```
- **Important Status Code Discrepancy:** `docs/openapi.yaml` path entries often list `422`, whereas `ValidationError` and `ZodError` **always return HTTP `400`** with `code: "VALIDATION_ERROR"` and `details: [{ field, message, code }]`.
- **Standard Error Codes (`app-error.ts` & services):**
  - `400 VALIDATION_ERROR` (Zod, invalid JSON, `parseBigIntId`, `parseSmallIntId`, business rule validation, Prisma `P2003`)
  - `400 FILE_TOO_LARGE`, `400 FILE_TYPE_NOT_ALLOWED` (file uploads & imports)
  - `401 UNAUTHORIZED`, `401 INVALID_TOKEN`, `401 TOKEN_EXPIRED`, `401 SESSION_REVOKED`, `401 MISSING_TOKEN`, `401 TOKEN_REUSE_DETECTED`, `401 INVALID_CREDENTIALS`, `401 INVALID_AUTH_CODE`, `401 INVALID_FILE_SIGNATURE`
  - `403 FORBIDDEN`, `403 CORS_FORBIDDEN`
  - `404 NOT_FOUND` (also Prisma `P2025`)
  - `409 CONFLICT` (also Prisma `P2002`), `409 MEMBERSHIP_OVERLAP`, `409 PLAN_ALREADY_ACTIVE`, `409 IMPORT_HAS_ERRORS`, `409 IMPORT_NOT_COMMITTED`, `409 QR_ROTATION_REQUIRED` (code inside `details.code` while top-level `error.code` is `CONFLICT`)
  - `423 ACCOUNT_LOCKED` (login lockout)
  - `429 RATE_LIMITED` (`details: { retryAfterSeconds }`), `429 AUTH_CODE_LOCKED`
  - `500 INTERNAL_ERROR`

---

## 4. Pagination Conventions

**Confirmed (Implementation):** `lib/http/response.ts`, individual validators

- **Paginated Response Shape:**
  ```json
  {
    "success": true,
    "message": "...",
    "data": {
      "items": [...],
      "pagination": {
        "page": 1,
        "limit": 20,
        "total": 100,
        "totalPages": 5
      }
    }
  }
  ```
  (`totalPages` is `Math.max(1, Math.ceil(total / limit))`.)
- **Query Parameter Discrepancy (`limit` vs `page_size`):**
  - **Only `limit`** (default `20`, max `100`): `/users`, `/staff`, `/members`, `/plans`, `/plans/offers`, `/memberships`, `/payments`, `/refunds`, `/attendance`, `/attendance/me`, `/trainers`, `/trainers/assignments`. (`page_size` is ignored on these routes!)
  - **Accepts both `limit` and `page_size`** (default `20`, max `100`): `/expenses`, `/finance/outstanding`, `/imports`, `/imports/:id`, `/attendance/attempts`, `/audit-logs`.
  - **Accepts both `limit` and `page_size` (default `25`, max `100`):** `/notifications`, `/exercises`, `/workout-plans`, `/assignments`, `/me/workout-sessions`, `/members/:id/workout-sessions`.

---

## 5. Data Types: `BigInt`, `Decimal`, and Money

**Confirmed (Implementation):** `lib/http/response.ts`, `lib/utils/money.ts`, `services/*.ts`

- **`serializeJson()` (`lib/http/response.ts`):**
  - `bigint` -> JSON `string` (all record IDs except `SmallInt` lookups like `role.id`, `muscle_group.id`, `equipment_type.id` which are `number`).
  - `Date` -> ISO-8601 `string` (note: services using `formatDateOnly()` return `"YYYY-MM-DD"`, while raw `Date` values serialize as `"YYYY-MM-DDT00:00:00.000Z"`).
  - Prisma `Decimal` -> `String(value)`.
- **Money Values (`ETB`):**
  - `payments`, `finance`, `imports`, `members/:id/balance`, and `reports` format money amounts as 2-decimal strings (`"1500.00"`).
  - `plans` and `memberships` (`formatPlan`, `formatMembership`) serialize Prisma `Decimal` fields (`price`, `priceCharged`, `prepaidAmount`, `discountAmount`) directly via `String(value)` — e.g. `"1500"` or `"1500.00"` depending on Prisma `Decimal` representation, whereas `balance` inside `formatMembership` comes from `v_membership_balance` (`String(Decimal)`). **Always format money on display using the web money helper.**
  - **Exception:** `workout-plans`, `workout-sessions`, and `progress` convert `Decimal` weights/measurements (`target_weight_kg`, `weight_kg`, `height_cm`, `body_fat_pct`, `best_weight_kg`) using JavaScript `Number(...)`, returning JSON numbers (not strings).
- **Phone Normalization (`validators/auth.ts`):**
  - Strips spaces, `()`, `-`; converts Ethiopian local `09XXXXXXXX` / `07XXXXXXXX` to `+2519XXXXXXXX` / `+2517XXXXXXXX`; validates E.164 `^\+[1-9][0-9]{7,14}$`.

---

## 6. RBAC Roles & Permission Matrix

**Confirmed (Implementation):** `apps/api/prisma/migrations/20261204000000_baseline/migration.sql`, `lib/auth/guards.ts`

- **5 Seeded Roles:** `owner`, `admin`, `receptionist`, `trainer`, `member`.
- **28 Seeded Permissions & Default Role Assignments:**

| Permission | Owner | Admin | Receptionist | Trainer | Member | Notes / Usage |
|---|:---:|:---:|:---:|:---:|:---:|---|
| `members.read` | Yes | Yes | Yes | Yes | — | View members, history, memberships, dashboard section |
| `members.write` | Yes | Yes | Yes | — | — | Create/edit members, status, public notes, activation code |
| `members.private_notes` | Yes | Yes | — | Yes | — | Read/create private member notes |
| `members.import` | Yes | Yes | — | — | — | Template, preview, commit, undo member imports |
| `memberships.manage` | Yes | Yes | Yes | — | — | Assign, renew, extend, freeze, unfreeze, cancel, member status |
| `plans.manage` | Yes | — | — | — | — | Create/edit plans, translations, offers, membership `priceOverride` |
| `payments.record` | Yes | Yes | Yes | — | — | Record payments, attach proofs, member balance |
| `payments.verify` | Yes | Yes | Yes | — | — | Verify pending payments (`verifyImmediately`) |
| `payments.void` | Yes | Yes | — | — | — | Void non-refunded payments |
| `payments.refund` | Yes | Yes | — | — | — | Approve refunds |
| `expenses.manage` | Yes | — | — | — | — | Create/update/void expenses, read expense receipts |
| `finance.view` | Yes | — | — | — | — | Finance summary/monthly/outstanding, dashboard money, view payments |
| `attendance.view` | Yes | Yes | Yes | Yes | — | View attendance, today check-ins, attempts, member stats |
| `attendance.manual` | Yes | Yes | Yes | — | — | Manual check-in/out, auto-close |
| `attendance.override` | Yes | Yes | — | — | — | Override rejected check-in |
| `qr.manage` | Yes | Yes | — | — | — | View active gym QR (`GET /qr`) & rotate QR |
| `trainers.manage` | Yes | Yes | — | — | — | Create/toggle trainers, assign/reassign/end trainer assignments |
| `exercises.manage` | Yes | Yes | — | Yes | — | Create/update exercises and translations |
| `workout_plans.manage` | Yes | Yes | — | Yes | — | Create/replace/duplicate/deactivate workout plans |
| `workout_plans.assign` | Yes | Yes | — | Yes | — | Assign/update/pause/resume/end member workout plans |
| `progress.read` | Yes | Yes | — | Yes | — | View member measurements, strength, sessions, assessments, trainer dashboard |
| `progress.write` | Yes | — | — | Yes | — | Record member measurements & assessments (`admin` lacks write!) |
| `reports.view` | Yes | Yes | — | — | — | Run JSON reports |
| `reports.export` | Yes | Yes | — | — | — | Export reports to CSV/XLSX/PDF |
| `equipment.manage` | Yes | Yes | — | — | — | Seeded in DB (`equipment_items` table), **no API routes exist** |
| `settings.manage` | Yes | — | — | — | — | Get/update `gym_settings` |
| `staff.manage` | Yes | — | — | — | — | Manage users, staff, roles, permissions list |
| `audit.view` | Yes | — | — | — | — | View `audit_logs` |

- **Additional Code-Level Checks:**
  - `PUT /roles/:id/permissions` checks `requireRole(request, ["owner"])` directly (not `staff.manage`).
  - `GET /files/:id` checks `payments.read` (an unseeded permission code) alongside `payments.verify` / `payments.record`.
  - Trainers (`actor.role === "trainer"` or `!isManagerActor`) are automatically scoped to **currently assigned members** across Members, Memberships, Attendance, Trainer Assignments, Workout Assignments, Sessions, and Progress.
  - Member self-service endpoints (`/me/workout/*`, `/me/workout-sessions*`, `/me/progress/*`) enforce `requireRole(request, ["member"])` and block `inactive`/`suspended` members (`403`).

---

## 7. API Modules & Endpoint Specifications (All 172 Operations)

### Module 1: Health & Auth (`/health`, `/auth`)
**Confirmed (Implementation):** `health/route.ts`, `auth/**`, `validators/auth.ts`, `services/auth.service.ts`

| Method | Path | Auth / Perm | Request | Response (`data` unless noted) & Rules |
|---|---|---|---|---|
| `GET` | `/health` | Public | — | Raw JSON (no `data` wrapper): `{ success: true, message, version: "1.0", timestamp }` |
| `POST` | `/auth/register` | Public (RL `10/15m` per IP) | `{ fullName, phone, email?, password (8..128), preferredLanguage?, gender?, dateOfBirth?, address?, emergencyContactName?, emergencyContactPhone?, deviceInfo? }` | `201`: `{ user, accessToken, refreshToken, expiresIn }` + `gms_refresh_token` cookie. Extra endpoint (not in OpenAPI). |
| `POST` | `/auth/login` | Public (RL `50/15m` IP, `15/15m` IP+id) | `{ identifier (phone or email), password, deviceInfo? }` | `200`: `{ user, accessToken, refreshToken, expiresIn }` + cookie. `401 INVALID_CREDENTIALS`, `423 ACCOUNT_LOCKED`, `403 FORBIDDEN` (disabled). |
| `POST` | `/auth/refresh` | Public / Cookie or Body (RL `30/5m` IP) | `{ refreshToken?, deviceInfo? }` (optional JSON) | `200`: `{ accessToken, refreshToken, expiresIn }` + rotated cookie. `401 MISSING_TOKEN / INVALID_TOKEN / TOKEN_EXPIRED / TOKEN_REUSE_DETECTED`. |
| `POST` | `/auth/logout` | Optional Cookie/Body | `{ refreshToken? }` (optional JSON) | `200`: `{ loggedOut: true }` + clears cookie. |
| `POST` | `/auth/logout-all` | `requireAuth` | — | `200`: `{ revokedCount }` + clears cookie. Extra endpoint (not in OpenAPI). |
| `GET` | `/auth/me` | `requireAuth` | — | `200`: `{ user: { id, fullName, phone, email, photoUrl, preferredLanguage, status, activatedAt, lastLoginAt, createdAt, role: { code, name }, permissions: string[], member: { id, membershipCode } | null } }`. |
| `GET` | `/auth/sessions` | `requireAuth` | — | `200`: `{ sessions: [{ id, deviceInfo, createdAt, expiresAt }] }`. |
| `DELETE` | `/auth/sessions/:id` | `requireAuth` | Path `id` (BigInt) | `200`: `{ revoked: true }`. |
| `POST` | `/auth/activation/request` | Public (RL `5/15m` IP+id) | `{ identifier, channel?: "sms"|"email" }` | `200`: `{ sent: true, debugCode? }`. |
| `POST` | `/auth/activation/confirm` | Public (RL `10/15m` IP+id) | `{ identifier, code (6 digits), password, deviceInfo? }` | `200`: `{ user, accessToken, refreshToken, expiresIn }` + cookie. |
| `POST` | `/auth/password-reset/request` | Public (RL `5/15m` IP+id) | `{ identifier, channel?: "sms"|"email" }` | `200`: `{ sent: true, debugCode? }`. |
| `POST` | `/auth/password-reset/confirm` | Public (RL `10/15m` IP+id) | `{ identifier, code (6 digits), newPassword }` | `200`: `{ reset: true }` + clears cookie; revokes all user sessions. |
| `POST` | `/auth/change-password` | `requireAuth` | `{ currentPassword, newPassword, revokeOtherSessions?: true }` | `200`: `{ changed: true }`. Note: if `revokeOtherSessions` is true (default), revokes **all** `refresh_tokens` for user (including current `sid`!). |

**OpenAPI Discrepancies (Auth & Me):**
- OpenAPI paths `/auth/password/forgot`, `/auth/password/reset`, `/auth/password/change`, `/me`, `/me/sessions`, `/me/sessions/{id}` are implemented at `/auth/password-reset/request`, `/auth/password-reset/confirm`, `/auth/change-password`, `/auth/me`, `/auth/sessions`, `/auth/sessions/:id` (`PATCH /me` maps to `PATCH /users/:id`).
- `POST /auth/logout`, `/auth/password-reset/confirm`, `/auth/change-password`, `DELETE /auth/sessions/:id` return `200` JSON envelopes instead of `204`; activation/reset requests return `200` instead of `202`.
- `POST /auth/login` returns `{ user: { ..., role: { code, name }, permissions, member }, accessToken, refreshToken, expiresIn }` (`camelCase`) rather than OpenAPI's `{ access_token, refresh_token, token_type, user, me }`.
- Error codes use `INVALID_CREDENTIALS`, `ACCOUNT_LOCKED` (`423`), `INVALID_AUTH_CODE`, `AUTH_CODE_LOCKED` (`429`) instead of OpenAPI's `AUTH_INVALID_CREDENTIALS`, `AUTH_ACCOUNT_LOCKED`, `AUTH_CODE_INVALID`, etc.
- **Important Bug/Quirk:** `changePassword` revokes `where: { user_id, revoked_at: null }` without excluding the current session, so the active web session will immediately need re-login if `revokeOtherSessions` is `true`.

---

### Module 2: Users, Staff, Roles, Permissions & Admin (`/users`, `/staff`, `/roles`, `/permissions`, `/settings`, `/audit-logs`, `/internal/cron`)
**Confirmed (Implementation):** `users/**`, `staff/**`, `roles/**`, `permissions/**`, `settings/**`, `audit-logs/**`, `internal/cron/**`, `validators/users-staff.ts`, `validators/admin.ts`, `services/users-staff.service.ts`, `services/admin.service.ts`, `services/cron.service.ts`

- **Users (`users/**`) — Extra endpoints (only `PATCH /users/:id` maps to `PATCH /me`):**
  - `GET /users` (`staff.manage`): query `page`, `limit`, `search`, `role`, `status`, `activated` (`"true"|"false"`), `sortBy` (`createdAt|fullName|lastLoginAt`), `sortOrder`. Paginated `formatUser[]`.
  - `GET /users/:id` (`staff.manage` or self): returns `{ user }`.
  - `PATCH /users/:id` (`staff.manage` or self): `{ fullName?, phone?, email?, photoUrl?, preferredLanguage? }`. Returns `{ user }`.
  - `PATCH /users/:id/status` (`staff.manage`): `{ status: "active"|"disabled", reason? }`. Cannot disable self; revokes all sessions on disable.
  - `POST /users/:id/unlock` (`staff.manage`): resets `failed_login_count` and `locked_until`.
  - `GET /users/:id/sessions` (`staff.manage` or self), `DELETE /users/:id/sessions/:sessionId` (`staff.manage` or self), `POST /users/:id/sessions/revoke-all` (`staff.manage` or self).
- **Staff (`staff/**`):**
  - `GET /staff` (`staff.manage`): query `page`, `limit`, `search`, `role` (`owner|admin|receptionist|trainer`), `employmentStatus` (`active|on_leave|terminated`), `status` (`active|disabled`), `sortBy` (`createdAt|fullName|hiredOn`), `sortOrder`. Paginated `formatUser[]`.
  - `POST /staff` (`staff.manage`): `{ fullName, phone, email?, preferredLanguage?, roleCode, password?, jobTitle?, employmentStatus?, hiredOn?, notes?, trainerProfile?: { specialization?, bio?, isActive? } }`. `201 { staff }`. *Discrepancy:* does NOT auto-send activation code when `password` is omitted (contrary to OpenAPI summary). Only `owner` can create `owner`.
  - `GET /staff/:id` (`staff.manage`): `{ staff }`.
  - `PATCH /staff/:id` (`staff.manage`): updates user, `staff_profiles`, and/or `trainers`. `{ staff }`.
  - `PATCH /staff/:id/role` (`staff.manage`): `{ roleCode, reason? }`. Extra endpoint; creates `trainers` row if promoted to `trainer`. Owner cannot demote self.
  - `PATCH /staff/:id/status` (`staff.manage`): `{ status: "active"|"disabled", employmentStatus?, reason? }`. Covers OpenAPI `POST /staff/{id}/disable` and `POST /staff/{id}/enable`. Syncs `trainers.is_active` and revokes sessions if disabled.
- **Roles & Permissions:**
  - `GET /roles` (`staff.manage`): `200 { roles: [{ id, code, name, userCount, permissions: [{ id, code, description }] }] }`.
  - `GET /permissions` (`staff.manage`): `200 { permissions: [{ id, code, description }] }`.
  - `PUT /roles/:id/permissions` (`requireRole(["owner"])` — *Discrepancy:* OpenAPI says `staff.manage`): `{ permissionCodes: string[] }`. Blocks assigning permissions to `member`; blocks removing `staff.manage` from `owner`. Returns `200 { role }`.
- **Settings & Audit Logs:**
  - `GET /settings` (`settings.manage`): `200` with settings directly in `data` (`{ gym_name, logo_url, phone, email, address, currency, timezone, default_language, capacity, opening_time, closing_time, grace_days, auto_close_open_visits, busy_quiet_below_pct, busy_busy_above_pct }`).
  - `PATCH /settings` (`settings.manage`): same fields optional (`currency` must be `"ETB"`, `timezone` must be `"Africa/Addis_Ababa"` if sent; `busy_quiet_below_pct < busy_busy_above_pct`). `200` with settings in `data`.
  - `GET /audit-logs` (`audit.view`): query `page`, `limit`/`page_size`, `entity_type`, `entity_id`, `actor_id`, `from`, `to` (`YYYY-MM-DD`). Paginated `{ id, actor: { id, full_name } | null, action, entity_type, entity_id, before_data, after_data, created_at }`.
- **Internal Cron (`Authorization: Bearer <CRON_SECRET>`):**
  - `GET /internal/cron/expiry-notifications`: `200 { created: number }` (*Discrepancy:* OpenAPI specifies `JobResult` `{ job, affected, ran_at }`).
  - `GET /internal/cron/auto-close-visits`: `200 { job, affected, ran_at }`.
  - `GET /internal/cron/cleanup`: `200 { job, affected, ran_at }` (deletes `auth_codes` and `refresh_tokens` older than 30 days).

---

### Module 3: Members (`/members`)
**Confirmed (Implementation):** `members/**`, `validators/members.ts`, `services/members.service.ts`

- `GET /members` (`members.read`, trainers scoped to active assignments): query `page`, `limit`, `search`, `status` (`active|expired|suspended|frozen|inactive`), `manualStatus` (`none|suspended|frozen|inactive`), `gender`, `accountStatus` (`active|disabled`), `sortBy` (`createdAt|registeredOn|fullName|membershipCode`), `sortOrder`. Paginated `formatMember[]`. *Discrepancy:* OpenAPI uses `q`, `trainer_id`.
- `POST /members` (`members.write`): `{ fullName, phone, email?, preferredLanguage?, password?, gender?, dateOfBirth?, address?, emergencyContactName?, emergencyContactPhone?, registeredOn? }`. `201 { member }`. *Discrepancy:* Does not accept nested `membership`/`payment`/`trainer_id`, does not send activation code, no `Idempotency-Key`.
- `GET /members/me` (`requireAuth`): `200 { member: { ...formatMember(), attendanceStats, currentTrainer } }`. Extra endpoint (not in OpenAPI).
- `GET /members/:id` (`requireAuth`, self or `members.read` trainer-scoped): `200 { member: { ...formatMember(), attendanceStats, currentTrainer } }`.
- `PATCH /members/:id` (`members.write`): `{ fullName?, phone?, email?, photoUrl?, preferredLanguage?, gender?, dateOfBirth?, address?, emergencyContactName?, emergencyContactPhone? }`. `200 { member }`. *Discrepancy:* Uses `photoUrl` string instead of `photo_file_id`.
- `PATCH /members/:id/status` (`members.write` or `memberships.manage`): `{ manualStatus, reason?, accountStatus? }`. `200 { member }`. *Discrepancy:* OpenAPI specifies `PUT /members/{id}/status` with `{ status, reason }`.
- `POST /members/:id/activate` (`members.write` or `memberships.manage`) & `POST /members/:id/deactivate` (`{ reason }`): Extra endpoints returning `200 { member }`.
- `POST /members/:id/activation-code` (`members.write`, RL `5/15m` per IP+member): `202` empty body. (`MEMBERS_API.md` omits this route.)
- `GET /members/:id/balance` (`payments.record`): `200` **snake_case** `{ memberships: [{ id, member_id, plan_id, plan_name, duration_days, price_charged, prepaid_amount, start_date, end_date, status, days_left, renewed_from_id, cancelled_at, cancel_reason, balance: { price_charged, prepaid_amount, collected, awaiting_verification, outstanding, not_yet_paid, overpaid } }], total_outstanding, total_awaiting_verification }`. (`MEMBERS_API.md` omits this route.)
- `GET /members/:id/history` (`requireAuth`, self or `members.read` trainer-scoped): `200 { history: { memberId, membershipCode, memberships (raw snake_case), trainerAssignments (camelCase), recentAttendance (raw snake_case) } }`. Extra endpoint.
- `GET /members/:id/notes` (`requireAuth`, self or `members.read` or `members.private_notes`, trainer-scoped): `200 { notes }`; private notes hidden from self and callers lacking `members.private_notes`.
- `POST /members/:id/notes` (`members.private_notes` for private, `members.write` or `members.private_notes` for public, trainer-scoped): `{ body, isPrivate?: true }`. `201 { note }`.
- **Unimplemented OpenAPI `Members` Paths:** `GET /members/{id}/trainer-history`, `POST /members/{id}/trainer` (use `GET /members/:id/history` and `/trainers/assignments`).

---

### Module 4: Plans, Offers & Memberships (`/plans`, `/memberships`)
**Confirmed (Implementation):** `plans/**`, `memberships/**`, `validators/plans.ts`, `validators/memberships.ts`, `services/plans.service.ts`, `services/memberships.service.ts`

- **Plans (`/plans` — OpenAPI calls this `/membership-plans`):**
  - `GET /plans` (`requireAuth`; `plans.manage` or `memberships.manage` to see inactive): query `page`, `limit`, `search`, `isActive`, `lang` (`en|am|om`), `sortBy` (`createdAt|name|price|durationDays`), `sortOrder`. Paginated `formatPlan[]`.
  - `POST /plans` (`plans.manage`): `{ name, durationDays, price, description?, benefits?, isActive? }`. `201 { plan }`.
  - `GET /plans/:id` (`requireAuth`): `?lang=en|am|om`. `200 { plan }`. Extra endpoint.
  - `PATCH /plans/:id` (`plans.manage`): partial update (`200 { plan }`).
  - `POST /plans/:id/activate` & `POST /plans/:id/deactivate` (`plans.manage`): `200 { plan }`. Extra endpoints.
  - `PUT /plans/:id/translations/:lang` (`plans.manage`, `lang` in `am|om`): `{ name, description? }`. `200 { translation }`.
- **Offers (`/plans/offers` — OpenAPI calls this `/special-offers`):**
  - `GET /plans/offers` (`requireAuth`): query `page`, `limit`, `planId`, `isActive`. Paginated offers.
  - `POST /plans/offers` (`plans.manage`): `{ planId?, name, discountPercent? ^ discountAmount?, startsOn, endsOn, isActive? }`. `201 { offer }`.
  - `PATCH /plans/offers/:offerId` (`plans.manage`): `{ name?, startsOn?, endsOn?, isActive? }`. `200 { offer }`.
- **Memberships (`/memberships`):**
  - `GET /memberships` (`memberships.manage` or `members.read`, trainer-scoped): query `page`, `limit`, `memberId`, `planId`, `status` (`active|upcoming|expired|frozen|cancelled` — *note `upcoming` vs OpenAPI `scheduled`*), `sortBy` (`startDate|endDate|createdAt`), `sortOrder`. Paginated `formatMembership[]`.
  - `POST /memberships` (`memberships.manage`; `priceOverride` requires `plans.manage`): `{ memberId, planId, offerId?, startDate?, endDate?, priceOverride? }`. `201 { membership }`. (*OpenAPI has `POST /members/{id}/memberships` with `prepaid_amount`.*)
  - `GET /memberships/me` (`requireAuth`): `200 { memberships: formatMembership[] }` (covers OpenAPI `/me/membership` + `/me/memberships`).
  - `GET /memberships/expiring` (`memberships.manage` or `members.read`): `?days=0..90` (default `7`). `200 { expiring: [...] }` (*flat list vs OpenAPI grouped `ExpiringList`*).
  - `GET /memberships/:id` (`requireAuth`, self or `memberships.manage` or `members.read` trainer-scoped): `200 { membership }` (embeds `freezes`, `events`, `balance`).
  - `POST /memberships/:id/renew` (`memberships.manage`, `priceOverride` needs `plans.manage`): optional JSON `{ planId?, offerId?, startDate?, priceOverride? }`. `201 { membership }`.
  - `POST /memberships/:id/extend` (`memberships.manage`): `{ extraDays, reason }` (*OpenAPI uses `days`*). `200 { membership }`.
  - `POST /memberships/:id/cancel` (`memberships.manage`): `{ reason }`. `200 { membership }`.
  - `POST /memberships/:id/freeze` (`memberships.manage`): `{ freezeStart?, freezeEnd?, reason }`. `200 { membership }`.
  - `POST /memberships/:id/unfreeze` (`memberships.manage`): optional JSON `{ unfreezeDate? }`. Closes active freeze (`freeze_end = unfreezeDate - 1`), extends `endDate` & `durationDays` by frozen days (`409 MEMBERSHIP_OVERLAP` if collision); deletes 0-day freezes (`freeze_start >= unfreezeDate`) without extending. `200 { membership }`.

---

### Module 5: Payments, Refunds, Finance & Expenses (`/payments`, `/refunds`, `/expenses`, `/finance`)
**Confirmed (Implementation):** `payments/**`, `refunds/**`, `expenses/**`, `finance/**`, `validators/payments.ts`, `validators/finance.ts`, `services/payments.service.ts`, `services/finance.service.ts`

- **Payments (`camelCase` payloads — OpenAPI uses `snake_case`):**
  - `GET /payments` (`payments.record | payments.verify | payments.void | payments.refund | finance.view`): query `page`, `limit`, `memberId`, `membershipId`, `status` (`pending|verified|voided`), `method` (`cash|bank_transfer|telebirr|online`), `paymentType` (`membership|personal_training|product_sale|other`), `search`, `sortBy` (`paidAt|createdAt|amount|receiptNo`), `sortOrder`. (Covers OpenAPI `/payments` & `/payments/pending`; no `from`/`to` filters.)
  - `POST /payments` (`payments.record`; `verifyImmediately: true` also requires `payments.verify`): `{ memberId?, membershipId?, trainerId?, paymentType, method, amount (0.01..9999999999.99), referenceNo?, note?, verifyImmediately? }`. All methods (even `cash`) start as `pending` unless `verifyImmediately: true`. `201 { payment }`.
  - `GET /payments/me` (`requireAuth`): `200 { payments }` (replaces OpenAPI `/me/payments`).
  - `GET /payments/:id` (`requireAuth`, owning member or staff payment/finance perms): `200 { payment }`.
  - `POST /payments/:id/verify` (`payments.verify`): `200 { payment }`. `409 CONFLICT` if already verified/voided.
  - `POST /payments/:id/void` (`payments.void`): `{ reason }`. `200 { payment }`. `409 CONFLICT` if voided or has refunds.
  - `POST /payments/:id/attachments` (`payments.record`): `{ fileUrl ("https://..."), mimeType ("image/jpeg"|"image/png"|"image/webp"|"application/pdf") }`. `201 { attachment }` (*OpenAPI expects `{ file_id }`*).
  - `GET /payments/:id/receipt` (`requireAuth`, owning member or staff): returns binary `application/pdf` (`receipt-<receiptNo>.pdf`).
- **Refunds (`/refunds`):**
  - `GET /refunds` (`payments.refund | finance.view | payments.record`): query `page`, `limit`, `paymentId`, `memberId`. Paginated refunds. Extra endpoint.
  - `POST /refunds` (`payments.refund`): `{ paymentId, amount, reason }`. `201 { refund }`. Payment must be `verified`; cannot exceed refundable balance (`400 VALIDATION_ERROR`). (*OpenAPI path is `/payments/{id}/refunds`.*)
  - `GET /refunds/me` (`requireAuth`): `200 { refunds }`. Extra endpoint.
- **Expenses & Finance (`snake_case` payloads):**
  - `GET /expenses` (`expenses.manage`): query `page`, `limit`/`page_size`, `category`, `from`, `to`. Paginated expenses (includes voided).
  - `POST /expenses` (`expenses.manage`): `{ category, amount, spent_on?, description?, receipt_file_id? }`. `201` with `Expense` directly in `data`.
  - `PATCH /expenses/:id` (`expenses.manage`): partial update (`409` if voided). `200` with `Expense` in `data`.
  - `POST /expenses/:id/void` (`expenses.manage`): `{ reason }`. `200` with `Expense` in `data`.
  - `GET /finance/summary` (`finance.view`): required `?from=YYYY-MM-DD&to=YYYY-MM-DD`. `200 { from, to, revenue, refunds, expenses, net_profit, by_type, by_method, pending_amount, pending_count }`.
  - `GET /finance/monthly` (`finance.view`): `?year=2000..2100`. `200` array of `{ month, revenue, refunds, expenses, net_profit }`.
  - `GET /finance/outstanding` (`finance.view`): `page`, `limit`/`page_size`. Paginated outstanding membership balances.
- **Deferred / Unimplemented Online Payments (Chapa):**
  - `POST /me/online-payments`, `GET /me/online-payments/{tx_ref}`, `GET /online-payments`, `POST /webhooks/chapa` are **not implemented** (`x-status: deferred`).

---

### Module 6: Files, Dashboard, Reports & Imports (`/files`, `/dashboard`, `/reports`, `/imports`)
**Confirmed (Implementation):** `files/**`, `dashboard/summary/route.ts`, `reports/[report]/route.ts`, `imports/**`, `validators/{files,reports,imports}.ts`, `services/{files,reports,imports}.service.ts`

- **Files (`/files`):** *(Note: `FINAL_BACKEND_AUDIT_PHASE2_REPORT.md` notes `files` table migration `20261204113500_add_files_table` was applied to `gym_management_test` and may need checking on `gym_management`.)*
  - `POST /files` (`requireAuth`): `multipart/form-data` (`file` <= 5MB magic-byte checked `jpeg|png|webp|pdf`, `purpose`: `payment_proof|expense_receipt|avatar|logo`). `201 { id, purpose, mime_type, size_bytes, created_at }`.
  - `GET /files/:id` (`requireAuth` + role/perm access check): `200 { url, expires_at }` (HMAC-signed 10-min URL to `/api/v1/files/:id/content`).
  - `GET /files/:id/content` (HMAC query `expires` & `sig`, no Bearer): streams binary file (`401 INVALID_FILE_SIGNATURE`). Extra helper endpoint.
- **Dashboard & Reports:**
  - `GET /dashboard/summary` (`members.read | attendance.view | finance.view`): returns only sections matching caller's permissions (`members`/`new_registrations_this_month`/`expiring`/`recent_registrations`, `attendance`/`recent_checkins`, `money`/`recent_payments`). *Discrepancy:* `recent_payments` is summary-shaped, not full `Payment` schema.
  - `GET /reports/:report` (`reports.view`, plus `reports.export` if `format !== "json"`): 11 report names (`registrations`, `memberships`, `revenue`, `payments`, `expenses`, `profit`, `attendance`, `trainer-performance`, `workout-completion`, `consistency`, `measurement-changes`); query `from`, `to`, `format` (`json|csv|xlsx|pdf`). Max 2000 detail rows.
- **Imports (`/imports`):**
  - `GET /imports/template` (`members.import`): binary `.xlsx` (`Members` + `Membership Plans`).
  - `POST /imports` (`members.import`): `multipart/form-data` (`file` `.xlsx`/`.csv`, <= 5MB, <= 1000 rows). `201 { batch, rows, can_commit }`. (`can_commit` is `errorRows === 0 && okRows > 0`.)
  - `GET /imports` (`members.import`): `page`, `limit`/`page_size`. Paginated `ImportBatch[]`.
  - `GET /imports/:id` (`members.import`): `page`, `limit`/`page_size`. `200 { batch, rows: { items, pagination } }`.
  - `POST /imports/:id/commit` (`members.import`): `200` `ImportBatch` directly in `data` (`409 IMPORT_HAS_ERRORS`).
  - `POST /imports/:id/undo` (`members.import`): `200 { removed, kept, status }` (`409 IMPORT_NOT_COMMITTED`).

---

### Module 7: Attendance, Check-in, QR, Gym Info & Notifications (`/attendance`, `/checkin`, `/qr`, `/gym`, `/notifications`, `/me/push-tokens`)
**Confirmed (Implementation):** `attendance/**`, `checkin/**`, `qr/route.ts`, `gym/info/route.ts`, `notifications/**`, `me/push-tokens/**`, `validators/{attendance,notifications}.ts`, `services/{attendance,notifications}.service.ts`

- **Gym Info & Busy:**
  - `GET /gym/info` (Public, RL `60/60s` IP): `200 { gym_name, logo_url, phone, address, opening_time, closing_time, languages: ["en","am","om"], default_language }`.
  - `GET /attendance/busy` (`requireAuth`): `200 { busy: { now: { insideNow, capacity, pctFull, level }, byHour: [{ weekday, hour, avgCheckins }] } }`. (Replaces OpenAPI `/gym/busy` & `/attendance/busy-hours`.)
- **Check-in & QR:**
  - `POST /checkin/validate` (Public, RL `30/60s` IP): `{ token }` -> `200 { valid: true, gym_name } | { valid: false }`.
  - `GET /checkin/status` (`requireAuth`, requires member profile else `403`): `200 { state: "not_checked_in"|"checked_in"|"checked_out", attendance }`.
  - `GET /qr` (`qr.manage`): `200 { id, is_active, created_at, qr_url }` (`409` with `details.code: "QR_ROTATION_REQUIRED"` if legacy random token).
  - `POST /attendance/qr-token/rotate` (`qr.manage`): `201 { qr: { qrTokenId, rawToken } }`. (Replaces OpenAPI `/qr/rotate`; `attendance.service.ts:878` erroneously cites `/api/v1/qr/rotate`.)
  - `POST /attendance/qr-checkin` (`requireAuth` member): `{ qrToken }` -> `201 { attendance }`. (Replaces OpenAPI `POST /checkin`.)
  - `POST /attendance/qr-checkout` (`requireAuth` member): `{ qrToken }` -> `200 { attendance }`. (Replaces OpenAPI `POST /checkout` which had no body.)
- **Staff & Member Attendance:**
  - `GET /attendance` (`attendance.view`, trainer-scoped): query `page`, `limit`, `memberId`, `fromDate`, `toDate`, `method`, `openOnly`, `sortOrder`. Paginated `formatAttendance[]` (`camelCase`).
  - `GET /attendance/today` (`attendance.view`, trainer-scoped): `200 { checkins: [...] }`.
  - `GET /attendance/me` (`requireAuth` member): query `page`, `limit`, `fromDate`, `toDate`, `sortOrder`. Paginated `formatAttendance[]` (replaces OpenAPI `/me/attendance`).
  - `GET /attendance/me/stats` (`requireAuth` member) & `GET /attendance/members/:memberId/stats` (self or `attendance.view` trainer-scoped): `200 { stats }`. Extra endpoints.
  - `POST /attendance/manual-checkin` (`attendance.manual`, plus `attendance.override` if `override: true`): `{ memberId, override?, overrideReason? }`. `201 { attendance }`. (Replaces `/attendance/manual`.)
  - `POST /attendance/manual-checkout` (`attendance.manual`): `{ memberId }` -> `200 { attendance }`. (Replaces `/attendance/{id}/checkout`.)
  - `POST /attendance/auto-close` (`attendance.manual`): `200 { closedCount }`. Extra endpoint.
  - `GET /attendance/attempts` (`attendance.view`, **not** trainer-scoped): query `page`, `limit`/`page_size`, `result`, `from`, `to`, `member_id`. Paginated `snake_case` attempts.
- **Notifications & Push Tokens (`snake_case`):**
  - `GET /notifications` (`requireAuth`): query `page`, `page_size`/`limit` (default `25`), `unread_only`. Paginated notifications (includes `read_at`).
  - `GET /notifications/unread-count` (`requireAuth`): `200 { unread }`.
  - `POST /notifications/:id/read` (`requireAuth`): `200 { notification }` (not `204`).
  - `POST /notifications/read-all` (`requireAuth`): `200 { updated_count }` (not `204`).
  - `POST /me/push-tokens` (`requireAuth`): `{ token, platform: "android"|"ios" }` -> `200 { registered: true, platform }` (not `204`).
  - `DELETE /me/push-tokens/:token` (`requireAuth`): `200 { removed: true }` (not `204`).
  - *Limitation:* No external FCM/APNs/Email/SMS transport is installed.

---

### Module 8: Trainers & Trainer Dashboard (`/trainers`, `/trainer/dashboard`)
**Confirmed (Implementation):** `trainers/**`, `trainer/dashboard/route.ts`, `validators/trainers.ts`, `services/trainers.service.ts`

- `GET /trainers` (`requireAuth`; `trainers.manage` to see inactive — *OpenAPI says `members.read`*): query `page`, `limit`, `search`, `isActive`, `specialization`, `sortBy` (`fullName|createdAt`), `sortOrder`. Paginated `formatTrainer[]` (`camelCase`, includes `activeMembersCount`).
- `POST /trainers` (`trainers.manage`): `{ userId, specialization?, bio?, isActive? }`. Requires existing `staff_profiles`. `201 { trainer }`. Extra endpoint.
- `GET /trainers/:id` (`requireAuth`; inactive hidden as `404` without `trainers.manage`): `200 { trainer }`. Extra endpoint.
- `PATCH /trainers/:id` (`trainers.manage` or self; `isActive` requires `trainers.manage`): `{ specialization?, bio?, isActive? }`. `200 { trainer }`.
- `POST /trainers/:id/activate` & `POST /trainers/:id/deactivate` (`trainers.manage`): `200 { trainer }`. Extra endpoints.
- `GET /trainers/:id/members` (`trainers.manage` or self — *OpenAPI says `members.read`*): `200 { members: [...] }` (non-paginated array, unlike OpenAPI `MemberSummaryPage`).
- `GET /trainers/:id/stats` (`trainers.manage` or self): `200 { stats: { trainerId, activeMembers, totalAssignments, activeWorkoutPlans, totalAssessments } }`. Extra endpoint.
- `GET /trainers/assignments` (`trainers.manage` or `members.read`; trainers scoped to own): query `page`, `limit`, `trainerId`, `memberId`, `activeOnly`. Paginated assignments. Extra endpoint.
- `POST /trainers/assignments` (`trainers.manage`): `{ memberId, trainerId, startDate?, endDate?, reason? }`. `201 { assignment }`. (`409` on `trainer_assignment_no_overlap`). Replaces OpenAPI `POST /members/{id}/trainer`.
- `POST /trainers/assignments/reassign` (`trainers.manage`): `{ memberId, newTrainerId, startDate?, reason }`. Closes active assignment and opens new one. `201 { assignment }`. Extra endpoint.
- `POST /trainers/assignments/:assignmentId/end` (`trainers.manage`): optional `{ endDate?, reason? }`. `200 { assignment }`. Extra endpoint.
- `GET /trainers/me/assigned` (`requireAuth` member): `200 { currentTrainer }`. Extra endpoint.
- `GET /trainer/dashboard` (`progress.read` + active `trainers` profile, else `403`): `200 { members_total, off_plan, plans_ending_soon }` (`snake_case`).

---

### Module 9: Exercise Library (`/exercises`, `/muscle-groups`, `/equipment-types`)
**Confirmed (Implementation):** `exercises/**`, `muscle-groups/**`, `equipment-types/**`, `validators/exercises.ts`, `services/exercises.service.ts`

- **Localization:** `lang` query param (`en|am|om`) > `Accept-Language` header > `actor.preferredLanguage` > `"en"`.
- `GET /exercises` (`requireAuth`; `exercises.manage | workout_plans.manage` to see inactive): query `page`, `page_size`/`limit` (def `25`), `q`, `muscle_id`, `equipment_id`, `difficulty`, `exercise_type`, `active`, `lang`. Paginated `snake_case` exercises.
- `POST /exercises` (`exercises.manage`): `{ name, primary_muscle_id, secondary_muscle_ids?, equipment_id, exercise_type?, difficulty?, instructions?, is_active? }`. `201 { exercise }`.
- `GET /exercises/:id` (`requireAuth`): `?lang=`. `200 { exercise }`.
- `PATCH /exercises/:id` (`exercises.manage`): partial update. `200 { exercise }`.
- `PUT /exercises/:id/translations/:lang` (`exercises.manage`, `lang` in `am|om`): `{ name, instructions? }`. `200 { translation }` (*OpenAPI says `204`*).
- `GET /muscle-groups` & `GET /equipment-types` (`requireAuth`): `?lang=`. `200 { muscleGroups }` / `{ equipmentTypes }`.
- `PUT /muscle-groups/:id/translations/:lang` & `PUT /equipment-types/:id/translations/:lang` (`exercises.manage`, `lang` in `am|om`): `{ name }`. `200 { translation }` (*OpenAPI says `204`*).

---

### Module 10: Workout Plans & Assignments (`/workout-plans`, `/assignments`)
**Confirmed (Implementation):** `workout-plans/**`, `assignments/**`, `validators/workout-plans.ts`, `services/workout-plans.service.ts`

- **Hybrid Trainer Attribution:** Trainers always use their own active `trainers.id` (`403` if passing another `trainer_id`). `owner`/`admin` (or `trainers.manage`) may pass `trainer_id` or default to their own trainer profile (required if they lack a trainer profile).
- `GET /workout-plans` (`workout_plans.manage`): query `page`, `page_size`/`limit` (def `25`), `q`, `goal`, `difficulty`, `active`/`is_active`, `trainer_id`, `for_member_id`. Paginated plan summaries.
- `POST /workout-plans` (`workout_plans.manage`): `{ name, description?, goal, difficulty, duration_weeks?, days_per_week (1..7), for_member_id?, trainer_id?, days: [{ weekday (1..7), title, is_rest?, notes?, exercises: [{ exercise_id, position, sets, target_reps, target_reps_max?, rest_seconds?, target_weight_kg?, instructions? }] }] }`. `201 { plan }`.
- `GET /workout-plans/:id` (`workout_plans.manage`): `?lang=`. `200 { plan }` (with nested `days` and `exercises`).
- `PUT /workout-plans/:id` (`workout_plans.manage`): full replacement (same body as `POST`); preserves `workout_days.id` and `workout_day_exercises.id` for session history integrity. `200 { plan }`.
- `POST /workout-plans/:id/duplicate` (`workout_plans.manage`): optional `{ trainer_id? }`. `201 { plan }`.
- `POST /workout-plans/:id/deactivate` (`workout_plans.manage`): `200 { plan }`.
- `GET /assignments` (`workout_plans.assign`, trainers scoped to assigned members): query `page`, `page_size`/`limit` (def `25`), `member_id`, `plan_id`, `status`, `trainer_id`, `start_date_from`, `start_date_to`. Paginated assignments.
- `POST /assignments` (`workout_plans.assign`, trainers scoped): `{ plan_id, member_ids (1..100), start_date, end_date?, trainer_id? }`. All-or-nothing; `409 PLAN_ALREADY_ACTIVE` (`details.member_ids`) if any member has an active plan. `201 { assignments }`.
- `PATCH /assignments/:id` (`workout_plans.assign`): `{ start_date?, end_date? }`. `200 { assignment }` (`409` if `ended`).
- `POST /assignments/:id/pause` / `/resume` / `/end` (`workout_plans.assign`): `end` requires `{ end_reason }` (*OpenAPI uses `reason`*). `200 { assignment }` (`resume` checks `PLAN_ALREADY_ACTIVE`).

---

### Module 11: Member Workouts, Sessions & Progress (`/me/workout/*`, `/me/workout-sessions/*`, `/me/progress/*`, `/members/:id/{assessments,measurements,progress/strength,workout-sessions}`)
**Confirmed (Implementation):** `me/workout/**`, `me/workout-sessions/**`, `me/progress/**`, `members/[id]/{assessments,measurements,progress/strength,workout-sessions}/route.ts`, `validators/{workout-sessions,progress}.ts`, `services/{workout-sessions,progress}.service.ts`

- **Member Self-Service (`requireRole(["member"])` + active member profile):**
  - `GET /me/workout/plan`: `?lang=`. `200 { assignment, plan }` (`null` if no active assignment).
  - `GET /me/workout/today`: `?lang=`. `200 { assignment, day, is_rest, completed_today, session_id }` (uses `Africa/Addis_Ababa` ISO weekday `1..7`).
  - `GET /me/workout-sessions`: query `page`, `page_size`/`limit` (def `25`), `from`, `to`. Paginated `WorkoutSessionSummary[]`.
  - `PUT /me/workout-sessions/:client_id` (shares `[id]/route.ts`; `client_id` is UUID): `{ assignment_id?, day_id?, session_date?, started_at (ISO datetime w/ offset), finished_at?, status ("in_progress"|"completed"|"abandoned"), notes?, exercises: [{ exercise_id, source_day_exercise_id?, position, exercise_name, target_sets?, target_reps?, target_weight_kg?, rest_seconds?, notes?, sets: [{ client_id (UUID), set_number, reps_done, weight_kg, is_completed?, completed_at? }] }] }`. `201 { session }` on create, `200 { session }` on update/idempotent terminal retry; `409` on invalid terminal state change or foreign set `client_id`.
  - `GET /me/workout-sessions/:id` (shares `[id]/route.ts`; `id` is BigInt): `200 { session }`.
  - `GET /me/progress/measurements`: `200 { measurements }`.
  - `GET /me/progress/strength`: required `?exercise_id=`, optional `from`, `to`. `200 { points }`.
  - `GET /me/progress/consistency`: `200 { weekly (12 weeks), total_completed, last_workout_date, missed_days_last_30 }`.
- **Staff Progress Endpoints (trainers scoped to currently assigned members):**
  - `GET /members/:id/workout-sessions` (`progress.read`): query `page`, `page_size`/`limit` (def `25`). Paginated `WorkoutSessionSummary[]`.
  - `GET /members/:id/measurements` (`progress.read`): `200 { measurements }`.
  - `POST /members/:id/measurements` (`progress.write`): `{ measured_on?, weight_kg?, height_cm?, chest_cm?, waist_cm?, arm_cm?, thigh_cm?, body_fat_pct?, notes? }` (at least 1 metric required; rejects inactive/suspended members with `400`). `201 { measurement }`.
  - `GET /members/:id/progress/strength` (`progress.read`): required `?exercise_id=`, optional `from`, `to`. `200 { points }`.
  - `GET /members/:id/assessments` (`progress.read`): `200 { assessments }`.
  - `POST /members/:id/assessments` (`progress.write`): `{ summary, goals?, assessed_on?, trainer_id? }` (hybrid trainer attribution). `201 { assessment }`.

---

## 8. Summary of Unimplemented / Missing / Deferred Items

1. **Chapa Online Payments (`x-status: deferred` in `docs/openapi.yaml` — 4 operations):**
   - `POST /api/v1/me/online-payments`
   - `GET /api/v1/me/online-payments/{tx_ref}`
   - `GET /api/v1/online-payments`
   - `POST /api/v1/webhooks/chapa`
2. **Equipment & Maintenance (`equipment.manage` permission & DB tables exist, 0 API routes):**
   - `equipment_items` and `equipment_maintenance` exist in `schema.prisma` and `equipment.manage` is seeded for `owner`/`admin`, but no `/equipment` routes exist in `apps/api` or `docs/openapi.yaml`.
3. **OpenAPI Paths Not Implemented at Those Exact Paths (use the documented `apps/api` equivalents):**
   - Auth/Me: `/auth/password/{forgot,reset,change}`, `/me`, `/me/sessions*` -> `/auth/password-reset/*`, `/auth/change-password`, `/auth/me`, `/auth/sessions*`, `PATCH /users/:id`
   - Member App: `/me/membership`, `/me/memberships`, `/me/payments`, `/me/attendance` -> `/memberships/me`, `/payments/me`, `/attendance/me` + `/attendance/me/stats`
   - Gym/Check-in/Attendance: `/gym/busy`, `/attendance/busy-hours`, `/checkin`, `/checkout`, `/attendance/manual`, `/attendance/{id}/checkout`, `/qr/rotate` -> `/attendance/busy`, `/attendance/qr-checkin`, `/attendance/qr-checkout`, `/attendance/manual-checkin`, `/attendance/manual-checkout`, `/attendance/qr-token/rotate`
   - Members/Plans/Staff/Payments: `/members/{id}/trainer-history`, `/members/{id}/trainer`, `/members/{id}/memberships`, `/membership-plans*`, `/special-offers*`, `/payments/pending`, `/payments/{id}/refunds`, `/staff/{id}/{disable,enable}` -> `/members/:id/history`, `/trainers/assignments`, `/memberships`, `/plans*`, `/plans/offers*`, `/payments?status=pending`, `/refunds`, `/staff/:id/status`
4. **Known Backend Quirks / Bugs to Handle in `apps/web` (log in `docs/web/BACKEND_ISSUES.md` if encountered at runtime):**
   - `POST /auth/change-password` with `revokeOtherSessions: true` (default) revokes **all** sessions for the user without excluding the current `sid`.
   - `GET /files/:id` checks `payments.read` (not in seeded permissions) alongside `payments.verify` / `payments.record`.
   - `GET /checkin/status` returns `403` if user lacks a `members` record, while `/qr-checkin`, `/qr-checkout`, `/attendance/me` return `404`.
   - `GET /qr` legacy error message references non-existent `POST /api/v1/qr/rotate` instead of `/api/v1/attendance/qr-token/rotate`.
   - `GET /attendance/attempts` does not scope results to a trainer's assigned members (unlike `/attendance` and `/attendance/today`).
   - `apps/api/docs/ATTENDANCE_API.md` omits `GET /attendance/attempts`; `MEMBERS_API.md` omits `GET /members/:id/balance` and `POST /members/:id/activation-code`; `PAYMENTS_API.md` describes `/payments/:id/receipt` as JSON even though it returns `application/pdf`.
