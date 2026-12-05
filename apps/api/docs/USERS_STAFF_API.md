# Users & Staff Management API (`apps/api`)

All endpoints use prefix `/api/v1` and return the standard envelope:
- **Success**: `{ "success": true, "message": "...", "data": { ... } }`
- **Error**: `{ "success": false, "message": "...", "error": { "code": "...", "details": [] } }`

---

## 1. Users Endpoints (`/api/v1/users`)

| Method | Path | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/users` | `staff.manage` | List/search/filter/sort/paginate all users |
| `GET` | `/api/v1/users/:id` | `staff.manage` or self | Get user profile, role, permissions, staff/member summary |
| `PATCH` | `/api/v1/users/:id` | `staff.manage` or self | Update `fullName`, `phone`, `email`, `photoUrl`, `preferredLanguage` |
| `PATCH` | `/api/v1/users/:id/status` | `staff.manage` | Activate (`active`) or disable (`disabled`) user (revokes all sessions on disable) |
| `POST` | `/api/v1/users/:id/unlock` | `staff.manage` | Reset `failed_login_count` and clear `locked_until` |
| `GET` | `/api/v1/users/:id/sessions` | `staff.manage` or self | List active `refresh_tokens` sessions (no `token_hash` exposed) |
| `DELETE` | `/api/v1/users/:id/sessions/:sessionId` | `staff.manage` or self | Revoke a specific session |
| `POST` | `/api/v1/users/:id/sessions/revoke-all` | `staff.manage` or self | Revoke all active sessions for the user |

### Query Parameters (`GET /api/v1/users`)
- `page` (int >= 1, default `1`), `limit` (int 1..100, default `20`)
- `search` (matches `full_name`, `phone`, `email`)
- `role` (`owner` | `admin` | `receptionist` | `trainer` | `member`)
- `status` (`active` | `disabled`)
- `activated` (`true` | `false`)
- `sortBy` (`createdAt` | `fullName` | `lastLoginAt`), `sortOrder` (`asc` | `desc`)

---

## 2. Staff Endpoints (`/api/v1/staff`)

| Method | Path | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/staff` | `staff.manage` | List/search/filter/sort/paginate staff (`staff_profiles` + `users` + `trainers`) |
| `POST` | `/api/v1/staff` | `staff.manage` | Create staff user + `staff_profiles` (+ `trainers` if `trainer`) |
| `GET` | `/api/v1/staff/:id` | `staff.manage` | Get staff member details by `user_id` |
| `PATCH` | `/api/v1/staff/:id` | `staff.manage` | Update user fields, `staff_profiles`, and/or `trainers` profile |
| `PATCH` | `/api/v1/staff/:id/role` | `staff.manage` | Assign staff role (`owner`, `admin`, `receptionist`, `trainer`) |
| `PATCH` | `/api/v1/staff/:id/status` | `staff.manage` | Activate/deactivate staff (`status` + `employmentStatus`, revokes sessions if disabled) |

### Security Rules
- Only `owner` can create, update, or assign the `owner` role.
- Users cannot disable/deactivate their own account or demote their own `owner` role.
- Phone numbers are normalized (Ethiopian `09...`/`07...` -> `+251...`) and validated against E.164 (`^\+[1-9][0-9]{7,14}$`).
- All sensitive mutations record an entry in `audit_logs`.

---

## 3. Roles & Permissions Endpoints

| Method | Path | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/roles` | `staff.manage` | List all 5 roles with user counts and assigned permissions |
| `GET` | `/api/v1/permissions` | `staff.manage` | List all 28 seeded permission codes |
| `PUT` | `/api/v1/roles/:id/permissions` | Role `owner` | Replace permissions for a role (`member` cannot receive staff permissions; `owner` retains `staff.manage`) |

---

## 4. Error Responses
- `400 VALIDATION_ERROR`: Invalid body, query, or route ID.
- `401 UNAUTHORIZED` / `SESSION_REVOKED`: Missing, expired, or revoked token.
- `403 FORBIDDEN`: Missing `staff.manage` / `owner` privilege or self-protection guard triggered.
- `404 NOT_FOUND`: User, staff profile, role, or session not found.
- `409 CONFLICT`: Duplicate `phone` or `email`.
