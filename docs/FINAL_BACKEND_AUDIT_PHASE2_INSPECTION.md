# Final Backend Audit — Phase 2: Security Remediation Inspection (READ-ONLY)

> **Status:** Read-only inspection complete. No application code, tests, OpenAPI specs, or databases were modified.

---

## 1. Confirmed Findings vs. Partially Correct / Context-Dependent Findings

### A. Access-Token Session Binding — **Confirmed (High)**
- **Evidence:**
  - `AccessTokenPayload` in [tokens.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/lib/security/tokens.ts#L4-L10) contains `{ sub, role, jti, iat, exp }` — **no session ID (`sid`)**.
  - `registerMember` ([auth.service.ts:195-224](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/services/auth.service.ts#L195-L224)), `loginUser` ([auth.service.ts:313-332](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/services/auth.service.ts#L313-L332)), `refreshSession` ([auth.service.ts:433-454](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/services/auth.service.ts#L433-L454)), and `confirmActivation` ([auth.service.ts:749](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/services/auth.service.ts#L749)) create a `refresh_tokens` row and call `signAccessToken(userId, roleCode)` without binding `refresh_tokens.id`.
  - `requireAuth()` in [guards.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/lib/auth/guards.ts#L74-L88) runs:
    ```ts
    prisma.refresh_tokens.findFirst({
      where: { user_id: user.id, revoked_at: null, expires_at: { gt: new Date() } },
      select: { id: true },
    })
    ```
    Any active session for the same user keeps access tokens from a **revoked** session valid until the 15-minute JWT TTL expires.
- **Proposed Change:**
  1. Add `sid: string` (`refresh_tokens.id.toString()`) to `AccessTokenPayload` and `signAccessToken(userId, roleCode, { sessionId, ttlSeconds })`.
  2. Return `{ id: true }` from `tx.refresh_tokens.create(...)` in `registerMember`, `loginUser`, `refreshSession`, and `confirmActivation` and pass `sessionId`.
  3. In `requireAuth()`, validate `payload.sid` (reject tokens missing/invalid `sid` with `401 INVALID_TOKEN`) and query `prisma.refresh_tokens.findFirst({ where: { id: sidBigInt, user_id: user.id, revoked_at: null, expires_at: { gt: new Date() } } })`.
  4. Compatibility note: Existing pre-change access tokens without `sid` will be rejected (`401`), requiring clients to refresh or re-login once upon deployment. Integration tests that call `signAccessToken()` directly must pass the created `refresh_tokens.id`.

### B. Security Headers & CORS — **Confirmed (High)**
- **Evidence:**
  - [next.config.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/next.config.ts#L1-L17) defines no `headers()` rules.
  - `apps/api/src/middleware.ts` does not exist.
  - Because `apps/api` serves `/api/v1/*` to separate browser frontends (admin/trainer portals) and mobile clients, browser requests from a separate origin currently lack explicit CORS handling and global security headers (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Strict-Transport-Security`).
- **Proposed Change:**
  - Add `apps/api/src/middleware.ts` (matching `/api/:path*`):
    - Always attach `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, and `Strict-Transport-Security` (when `NODE_ENV === "production"`).
    - Read `CORS_ALLOWED_ORIGINS` (comma-separated exact origins, no `*` wildcard).
    - If `Origin` header is present:
      - If in allowlist -> set `Access-Control-Allow-Origin: <origin>`, `Vary: Origin`, `Access-Control-Allow-Methods`, `Access-Control-Allow-Headers`, `Access-Control-Allow-Credentials: true`; respond `204` to `OPTIONS` preflight.
      - If **not** in allowlist -> reject `OPTIONS` / cross-origin requests with `403` (never emit `Access-Control-Allow-Origin: *`).
    - If `Origin` header is absent (same-origin server calls, mobile apps, curl, Vitest `NextRequest`) -> allow normally with security headers.

### C. Payment Self-Verification — **Confirmed Behavior, Policy Approval Needed (Medium)**
- **Evidence:**
  - `verifyPayment()` in [payments.service.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/services/payments.service.ts#L485-L536) checks `payments.verify` permission at [payments/[id]/verify/route.ts:13](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/app/api/v1/payments/[id]/verify/route.ts#L13) and locks the row `FOR UPDATE`, but does **not** check `existing.recorded_by === actor.userId`.
  - Note: In [gym_database_v1.2.sql:1308-1311](file:///c:/Users/User/Desktop/gym-management-system/gym_database_v1.2.sql#L1308-L1311), `receptionist` is seeded with both `payments.record` and `payments.verify`. Blocking self-verification means a single-receptionist desk cannot verify its own pending bank/Telebirr entries without an admin/owner.
- **Proposed Change (Pending Owner Approval):**
  - If approved: in `verifyPayment()`, reject `existing.recorded_by === actor.userId` with `403 ForbiddenError("You cannot verify a payment that you recorded yourself")`.

### D. File Storage & Migration Deployment — **Confirmed (High Deployment Readiness)**
- **Evidence:**
  - [20261204113500_add_files_table/migration.sql](file:///c:/Users/User/Desktop/gym-management-system/apps/api/prisma/migrations/20261204113500_add_files_table/migration.sql) exists in `apps/api/prisma/migrations/` and was applied to `gym_management_test` only (`gym_management` has **not** been migrated yet).
  - [file-storage.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/lib/storage/file-storage.ts#L10-L21) throws in `NODE_ENV === "production"` if `FILE_STORAGE_DIR` is unset, and [tokens.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/lib/security/tokens.ts#L51-L64) requires `FILE_SIGNING_SECRET` (`>= 32` chars) in production.
  - **Platform Note:** Local disk storage (`LocalPrivateFileStorage`) is suitable only for single-instance/Docker deployments with a persistent volume mounted at `FILE_STORAGE_DIR`; multi-instance or ephemeral serverless deployments require an S3-compatible `FileStorageProvider` implementation.
- **Deployment Plan (To Document, Not Execute on Prod):**
  1. Back up `gym_management` / production DB (`pg_dump`).
  2. Verify target `DATABASE_URL` before running `npx prisma migrate deploy`.
  3. Mount persistent volume at `FILE_STORAGE_DIR` and set `FILE_SIGNING_SECRET`.
  4. Rollback: drop `files` table + `file_purpose` enum only if no dependent records exist.

### E. Rate Limiting — **Partially Context-Dependent (Medium)**
- **Evidence:**
  - [rate-limit.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/lib/security/rate-limit.ts#L7-L57) uses a process-local `Map`.
  - [docker-compose.yml](file:///c:/Users/User/Desktop/gym-management-system/docker-compose.yml) defines a single-node setup. For single-instance deployment, the existing in-memory sliding window is sufficient and avoids adding Redis. For multi-instance scaling later, swap `rate-limit.ts` to Redis or PostgreSQL without changing callers.

---

## 2. Required Environment Variables

| Variable | Purpose | Production Requirement |
|---|---|---|
| `JWT_ACCESS_SECRET` | Signs access JWTs | Required (`>= 32` chars) |
| `AUTH_CODE_SECRET` | Signs OTP/auth codes | Required |
| `QR_TOKEN_SECRET` | Derives gym QR tokens | Required (`>= 32` chars) |
| `QR_BASE_URL` | Frontend check-in URL base | Required |
| `FILE_SIGNING_SECRET` | Signs 10-min file download URLs | Required (`>= 32` chars) |
| `FILE_STORAGE_DIR` | Persistent private upload path | Required (persistent volume) |
| `CRON_SECRET` | Authenticates `/internal/cron/*` | Required |
| `CORS_ALLOWED_ORIGINS` | Comma-separated browser origins | Required when browser clients are cross-origin |

---

## 3. Proposed Tests (Phase 2/3)

- **Session Binding:** Revoking Session A invalidates Session A's access token (`401 SESSION_REVOKED`) while Session B remains active (`200`); `logout-all` invalidates all sessions; refresh rotation + reuse detection still work; tokens missing `sid` are rejected (`401`).
- **CORS & Security Headers:** Responses include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`; approved `Origin` receives CORS headers + `204` preflight; unapproved `Origin` is rejected (`403`); requests without `Origin` (mobile/same-origin) succeed.
- **Payment Self-Verification (only if approved):** Recorder cannot verify own payment (`403`); different authorized verifier succeeds (`200`).

---

## 4. Database Changes

- **None required** for Phase 2 security remediations (`refresh_tokens.id` already exists).

---

**Phase 1 inspection complete (READ-ONLY).** Waiting for your review and explicit decisions (especially on **Payment Self-Verification** and **CORS allowlist behavior**) before starting Phase 2 implementation.
