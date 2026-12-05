# Members Management API (`apps/api`)

All endpoints use prefix `/api/v1` and return the standard JSON envelope (`success`, `message`, `data` / `error`).

---

## Endpoints (`/api/v1/members`)

| Method | Path | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/members` | `members.read` | List/search/filter/sort/paginate members (trainers see only assigned members) |
| `POST` | `/api/v1/members` | `members.write` | Register a new member (`users` + `members`, auto-generates `GYM-XXXXXX`) |
| `GET` | `/api/v1/members/me` | Authenticated | Get the authenticated member's own profile, status, stats, and trainer |
| `GET` | `/api/v1/members/:id` | `members.read` or self | Get member profile, computed `v_member_status`, attendance stats, current trainer |
| `PATCH` | `/api/v1/members/:id` | `members.write` | Update member contact (`users`) and personal (`members`) details |
| `PATCH` | `/api/v1/members/:id/status` | `members.write` or `memberships.manage` | Set `manualStatus` (`none` \| `suspended` \| `frozen` \| `inactive`) + `reason` + optional `accountStatus` |
| `POST` | `/api/v1/members/:id/activate` | `members.write` or `memberships.manage` | Activate member (`accountStatus: active`, `manualStatus: none`) |
| `POST` | `/api/v1/members/:id/deactivate` | `members.write` or `memberships.manage` | Deactivate member (`accountStatus: disabled`, `manualStatus: inactive`, revokes sessions) |
| `GET` | `/api/v1/members/:id/history` | `members.read` or self | Get membership history, trainer assignment history, and recent attendance |
| `GET` | `/api/v1/members/:id/notes` | `members.read` / `members.private_notes` / self | List member notes (private notes hidden unless `members.private_notes`) |
| `POST` | `/api/v1/members/:id/notes` | `members.private_notes` (private) / `members.write` (public) | Add a note to a member |

---

## Query Parameters (`GET /api/v1/members`)
- `page` (default `1`), `limit` (1..100, default `20`)
- `search` (matches `membership_code`, `full_name`, `phone`, `email`)
- `status` (`active` | `expired` | `suspended` | `frozen` | `inactive` from `v_member_status`)
- `manualStatus` (`none` | `suspended` | `frozen` | `inactive`)
- `gender` (`male` | `female` | `other`)
- `accountStatus` (`active` | `disabled`)
- `sortBy` (`createdAt` | `registeredOn` | `fullName` | `membershipCode`), `sortOrder` (`asc` | `desc`)

---

## Validation & Business Rules
- Phone numbers are normalized (Ethiopian `09...`/`07...` -> `+251...`) and validated against E.164 (`^\+[1-9][0-9]{7,14}$`).
- `dateOfBirth` must be in `YYYY-MM-DD` format and strictly in the past.
- `manualStatus` other than `none` requires a non-empty `reason` (enforced by Zod and DB constraint `members_status_reason`).
- Trainers can only view or add notes for members currently assigned to them (`member_trainer_assignments`).
- All mutations record entries in `audit_logs`.
