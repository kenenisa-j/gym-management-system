# Attendance & Check-In API (`apps/api`)

All endpoints use prefix `/api/v1` and `Africa/Addis_Ababa` local calendar dates (`attendance.local_date` filled by PostgreSQL trigger `attendance_local_date`).

---

## Endpoints (`/api/v1/attendance`)

| Method | Path | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/attendance` | `attendance.view` | List/filter/paginate attendance history (trainers scoped to assigned members) |
| `GET` | `/api/v1/attendance/today` | `attendance.view` | Today's check-ins (`v_today_checkins`, trainer-scoped) |
| `GET` | `/api/v1/attendance/busy` | Authenticated | Current gym occupancy & hourly averages (`v_gym_busy_now`, `v_busy_by_hour`) |
| `GET` | `/api/v1/attendance/me` | Authenticated | Member's own attendance history |
| `GET` | `/api/v1/attendance/me/stats` | Authenticated | Member's own visit stats (`v_member_attendance_stats`) |
| `GET` | `/api/v1/attendance/members/:memberId/stats` | `attendance.view` (trainer-scoped) or self | Member visit stats (`v_member_attendance_stats`) |
| `POST` | `/api/v1/attendance/qr-token/rotate` | `qr.manage` | Rotate active gym QR token via `rotate_qr_token()` (returns raw token once) |
| `POST` | `/api/v1/attendance/qr-checkin` | Authenticated member | Self check-in with gym QR token via `checkin_member()` |
| `POST` | `/api/v1/attendance/qr-checkout` | Authenticated member | Self check-out with gym QR token via `checkout_member()` |
| `POST` | `/api/v1/attendance/manual-checkin` | `attendance.manual` (`attendance.override` if `override: true`) | Staff manual check-in (with optional audited override) |
| `POST` | `/api/v1/attendance/manual-checkout` | `attendance.manual` | Staff manual check-out via `checkout_member()` |
| `POST` | `/api/v1/attendance/auto-close` | `attendance.manual` | Auto-close forgotten visits past closing time via `auto_close_open_visits()` |

---

## Business & Integrity Rules
- **Eligibility**: `evaluate_checkin()` / `checkin_member()` checks `manual_status` (`suspended`, `frozen`, `inactive`), active `membership_freezes`, `attendance_one_per_day`, and active `memberships` including `gym_settings.grace_days`.
- **Concurrency**: PostgreSQL `UNIQUE (member_id, local_date)` (`attendance_one_per_day`) + `ON CONFLICT DO NOTHING` inside `checkin_member()` prevents duplicate daily check-ins.
- **Audit**: Every scan/manual attempt is logged in `checkin_attempts`; staff actions, QR rotations, and overrides are logged in `audit_logs`.
