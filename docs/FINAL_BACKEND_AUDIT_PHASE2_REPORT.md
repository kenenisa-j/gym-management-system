# Final Backend Audit — Phase 2: Security Remediation Report

> **Verification Note:** `run_command` is blocked in this environment (`Access is denied..`), so local execution of `typecheck`, `lint`, `test:unit`, and `test:integration` is **pending user execution** before findings can be marked verified-passing.

---

## 1. Findings & Implementation Status

| Finding | Decision | Implementation Status |
|---|---|---|
| **1. Access-Token Session Binding** | Implement (`sid` bound to `refresh_tokens.id`) | **Implemented** — Pending local test execution |
| **2. Security Headers** | Implement (Next.js 16 `headers()` + `proxy.ts`) | **Implemented** — Pending local test execution |
| **3. Conditional CORS** | Implement exact `CORS_ALLOWED_ORIGINS` allowlist in `proxy.ts` | **Implemented** — Pending local test execution |
| **4. Payment Self-Verification** | No change (preserve single-desk receptionist behavior) | **Preserved** (no code changes) |
| **5. File Storage & Module 19 Migration** | Documentation only (do not touch `gym_management`) | **Documented below** |
| **6. Rate Limiting** | No change (keep process-local v1 limiter) | **Preserved & documented below** |

---

## 2. Files Created & Modified

### Created
- **[src/lib/security/headers.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/lib/security/headers.ts)** — `getSecurityHeaders()`, `getAllowedCorsOrigins()`, `isOriginAllowed()`.
- **[src/proxy.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/proxy.ts)** — Next.js 16 `proxy()` handler for `/api/:path*` attaching security headers and enforcing `CORS_ALLOWED_ORIGINS` (rejects unapproved origins with `403`, handles `OPTIONS` with `204`, never uses `*`, allows non-browser/mobile/same-origin requests without `Origin`).

### Modified
- **[src/lib/security/tokens.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/lib/security/tokens.ts)** — Added `sid?: string` to `AccessTokenPayload` and `{ sessionId }` option to `signAccessToken()`.
- **[src/lib/auth/guards.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/lib/auth/guards.ts#L74-L105)** — `requireAuth()` now requires `payload.sid` and verifies that exact `refresh_tokens.id` (`user_id`, `revoked_at: null`, `expires_at > now()`) is active.
- **[src/services/auth.service.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/services/auth.service.ts)** — `registerMember`, `loginUser`, `refreshSession`, and `confirmActivation` now bind issued access tokens to the created `refresh_tokens.id`.
- **[next.config.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/next.config.ts)** — Added `headers()` returning `getSecurityHeaders()` (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, and `Strict-Transport-Security` in production).
- **Tests Updated / Added:**
  - [tests/unit/security.test.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/tests/unit/security.test.ts) (added `sid`, security header, and CORS allowlist unit tests)
  - [tests/integration/auth.integration.test.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/tests/integration/auth.integration.test.ts) (added Session A revocation vs Session B isolation + unbound token rejection tests)
  - Updated `signAccessToken` helpers with `sessionId` in `reports.integration.test.ts`, `trainer-dashboard.integration.test.ts`, and `module15..21` integration tests.

---

## 3. Rollout & Deployment Notes

### Existing Access Tokens Compatibility
- Access tokens issued **before** this change lack `sid` and will be rejected by `requireAuth()` with `401 INVALID_TOKEN`. Because access token TTL is 15 minutes, active users will transparently refresh via `POST /api/v1/auth/refresh` (which issues a new `sid`-bound access token) or re-authenticate once.

### Module 19 (`files`) Migration & Persistent Storage Plan
- **Current status:** `20261204113500_add_files_table/migration.sql` is applied to `gym_management_test` **only**; `gym_management` and production databases have **not** been modified.
- **Deployment steps:**
  1. Back up target database (`pg_dump`) before migration.
  2. Verify `DATABASE_URL` points to the intended target database, then run `npx prisma migrate deploy` and `npx prisma generate`.
  3. Mount persistent storage at `FILE_STORAGE_DIR` (outside `public/`) and set `FILE_SIGNING_SECRET` (`>= 32` random chars).
  4. **Rollback:** If rolling back before file uploads exist, drop `files` and `file_purpose` only after verifying no `expenses.receipt_url` references `/api/v1/files/*`.

### Rate Limiting Scope
- Process-local sliding-window rate limiting ([rate-limit.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/src/lib/security/rate-limit.ts)) is retained for single-node v1 deployment. Distributed rate limiting (Redis or PostgreSQL) will be required if horizontally scaling across multiple instances or serverless functions.

---

## 4. Verification Status

- `npm run typecheck`, `npm run lint`, `npm run test:unit`, `npm run test:integration` — **Pending local execution** (`run_command` blocked with `Access is denied..`).
