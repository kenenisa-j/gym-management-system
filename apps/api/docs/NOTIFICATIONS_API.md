# Notifications API (Module 12)

Base path: `/api/v1`

## Capabilities & External Delivery Limitation

- **Supported**:
  - In-app notifications (`notifications` table)
  - Device push-token registration (`push_tokens` table for `android` and `ios`)
  - Automated membership-expiry notification generation via PostgreSQL `generate_expiry_notifications()`
- **Not Installed**:
  - External FCM/APNs push delivery and Email/SMS transport providers are **not** currently installed. Device tokens and in-app notifications are persisted and ready for future provider integration.

## Authentication & Security

- User endpoints (`/notifications*`, `/me/push-tokens*`) require a valid Bearer access token (`requireAuth`) and are strictly scoped to `actor.userId`.
- `GET /api/v1/internal/cron/expiry-notifications` does **not** accept user JWTs; it requires `Authorization: Bearer <CRON_SECRET>`, failing closed (`401`) if `CRON_SECRET` is unset and comparing SHA-256 digests with `crypto.timingSafeEqual`.

## Push Token & Shared-Device Behavior

- `push_tokens.token` is globally unique. `POST /api/v1/me/push-tokens` performs an `upsert` by `token`, updating `user_id`, `platform`, and `last_seen_at` so shared devices switching accounts do not fail on duplicate token constraints.
- `DELETE /api/v1/me/push-tokens/[token]` deletes only where `{ token, user_id: actor.userId }` matches (`404` otherwise).

## Expiry Notification Idempotency

- `generate_expiry_notifications()` inserts `membership_expiring` (7/3/1 days left) and `membership_expired` (up to 3 days past) rows using `dedupe_key` (`expiry:<id>:<days_left>` or `expired:<id>`) with `ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`. Re-running the cron endpoint on the same day is safe and idempotent.

---

## Endpoints (7 Operations)

### 1. List My Notifications
- **Method & Path**: `GET /api/v1/notifications`
- **Query**: `page` (`>= 1`, default `1`), `page_size` / `limit` (`1..100`, default `25`), `unread_only` (`"true" | "false"`)
- **Response**: `200 OK` paginated list (`data.items`, ordered newest first)

### 2. Get Unread Notification Count
- **Method & Path**: `GET /api/v1/notifications/unread-count`
- **Response**: `200 OK` (`data: { unread }`)

### 3. Mark One Notification as Read
- **Method & Path**: `POST /api/v1/notifications/[id]/read`
- **Path Param**: `id` (positive BigInt)
- **Response**: `200 OK` (`data.notification` with `is_read: true`, `read_at`); `404` if missing or owned by another user

### 4. Mark All Notifications as Read
- **Method & Path**: `POST /api/v1/notifications/read-all`
- **Response**: `200 OK` (`data: { updated_count }`)

### 5. Register Push Token
- **Method & Path**: `POST /api/v1/me/push-tokens`
- **Request Body**: `{ "token": "fcm-device-token", "platform": "android" }` (`platform`: `android | ios`, `token`: `1..512` chars)
- **Response**: `200 OK` (`data: { registered: true, platform }`)

### 6. Remove Push Token
- **Method & Path**: `DELETE /api/v1/me/push-tokens/[token]`
- **Response**: `200 OK` (`data: { removed: true }`); `404` if missing or owned by another user

### 7. Daily Expiry Notifications Cron
- **Method & Path**: `GET /api/v1/internal/cron/expiry-notifications`
- **Auth**: `Authorization: Bearer <CRON_SECRET>`
- **Response**: `200 OK` (`data: { created }`)

---

## Known Differences from `docs/openapi.yaml`

1. **Global response envelope**: All endpoints return `{ success, message, data }` (including `POST /notifications/[id]/read`, `POST /notifications/read-all`, `POST /me/push-tokens`, and `DELETE /me/push-tokens/[token]`, which return `200 OK` instead of `204 No Content`).
2. **Validation HTTP status**: Validation errors return `400 VALIDATION_ERROR` instead of `422`.
3. **`BigInt` IDs**: Serialized as JSON `string`s instead of JSON `integer`s.
