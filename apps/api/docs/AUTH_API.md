# Authentication & Authorization Module (`apps/api`)

## Overview
- **Access Tokens**: Short-lived HS256 JWTs (`Authorization: Bearer <token>`), default 15 minutes (`JWT_ACCESS_TTL_SECONDS`).
- **Refresh Tokens**: 48-byte cryptographically random tokens stored as SHA-256 hashes in `refresh_tokens`.
  - Delivered both in the JSON response (for React Native / Expo mobile) and as an `HttpOnly`, `SameSite=Lax` cookie (`gms_refresh_token`, scoped to `/api/v1/auth`) for web.
  - **Rotation & Reuse Detection**: Every `/auth/refresh` atomically revokes the used token and issues a new one. Presenting an already-revoked token revokes **all** active sessions for that user and logs `auth.refresh_reuse_detected` in `audit_logs`.
- **Password Hashing**: Node.js `crypto.scrypt` (`N=16384, r=8, p=1`, 16-byte random salt, 64-byte key) with `crypto.timingSafeEqual`.
- **Account Lockout & Rate Limiting**: 5 consecutive failed logins lock the account for 15 minutes (`failed_login_count`, `locked_until`), plus IP/identifier sliding-window rate limiting.
- **RBAC**: `requireAuth`, `requirePermission`, `requireAnyPermission`, and `requireRole` load live `users.status` and `role_permissions` from PostgreSQL on every protected request.

## Endpoints (`/api/v1/auth`)

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Public | Self-register a `member` account + `members` profile |
| `POST` | `/api/v1/auth/login` | Public | Login with phone (E.164 or `09`/`07` local) or email |
| `POST` | `/api/v1/auth/refresh` | Refresh token | Rotate refresh token and issue new access token |
| `POST` | `/api/v1/auth/logout` | Optional | Revoke current refresh token and clear cookie |
| `POST` | `/api/v1/auth/logout-all` | Bearer | Revoke all active sessions for current user |
| `GET` | `/api/v1/auth/me` | Bearer | Get authenticated user profile, role, and permissions |
| `GET` | `/api/v1/auth/sessions` | Bearer | List active sessions (without exposing `token_hash`) |
| `DELETE` | `/api/v1/auth/sessions/:id` | Bearer | Revoke a specific session belonging to current user |
| `POST` | `/api/v1/auth/activation/request` | Public | Request 6-digit activation code (`auth_codes`) |
| `POST` | `/api/v1/auth/activation/confirm` | Public | Confirm activation code and set initial password |
| `POST` | `/api/v1/auth/password-reset/request` | Public | Request 6-digit password reset code |
| `POST` | `/api/v1/auth/password-reset/confirm` | Public | Confirm reset code, update password, revoke sessions |
| `POST` | `/api/v1/auth/change-password` | Bearer | Change password for authenticated user |

## Running Tests
```bash
cd apps/api
npm install
npm run typecheck
npm run lint
npm run test:unit
npm run test:integration
```
