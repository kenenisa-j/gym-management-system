# Trainers & Trainer Management API (`apps/api`)

All endpoints use prefix `/api/v1` and `Africa/Addis_Ababa` calendar dates.

---

## 1. Trainer Profiles (`/api/v1/trainers`)

| Method | Path | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/trainers` | Authenticated (`trainers.manage` to see inactive) | List/search/filter/sort/paginate trainers |
| `POST` | `/api/v1/trainers` | `trainers.manage` | Create a trainer profile for an existing `staff_profiles` user |
| `GET` | `/api/v1/trainers/:id` | Authenticated (`trainers.manage` if inactive) | Get trainer profile and active member count |
| `PATCH` | `/api/v1/trainers/:id` | `trainers.manage` or self (`isActive` requires `trainers.manage`) | Update `specialization`, `bio`, or `isActive` |
| `POST` | `/api/v1/trainers/:id/activate` | `trainers.manage` | Activate trainer (`is_active = true`) |
| `POST` | `/api/v1/trainers/:id/deactivate` | `trainers.manage` | Deactivate trainer (`is_active = false`) |
| `GET` | `/api/v1/trainers/:id/members` | `trainers.manage` or self | List currently assigned members |
| `GET` | `/api/v1/trainers/:id/stats` | `trainers.manage` or self | Get trainer stats (active members, total assignments, plans, assessments) |

---

## 2. Member-Trainer Assignments (`/api/v1/trainers/assignments` & `me`)

| Method | Path | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/trainers/assignments` | `trainers.manage` or `members.read` (trainers scoped to own) | List assignment history |
| `POST` | `/api/v1/trainers/assignments` | `trainers.manage` | Assign a member to an active trainer (prevents overlap) |
| `POST` | `/api/v1/trainers/assignments/reassign` | `trainers.manage` | Close previous assignment and assign new active trainer |
| `POST` | `/api/v1/trainers/assignments/:assignmentId/end` | `trainers.manage` | End an assignment (`endDate >= startDate`) |
| `GET` | `/api/v1/trainers/me/assigned` | Authenticated member | Get member's own current trainer from `v_current_trainer` |

---

## Business & Integrity Rules
- Inactive/disabled trainers cannot receive new member assignments.
- `member_trainer_assignments` enforces inclusive `daterange(start_date, end_date, '[]')` non-overlap per member (`trainer_assignment_no_overlap` -> `409 CONFLICT`).
- Assignment history is preserved (never deleted); reassignments close the prior assignment before opening the new one.
- All mutations are logged in `audit_logs`.


---

## 3. Signed-In Trainer Dashboard (`GET /api/v1/trainer/dashboard`)

- **Permission**: `progress.read` + active `trainers` profile (`is_active = true`, `staff_profiles.employment_status = 'active'`, `users.status = 'active'`; `403` otherwise, including for `owner`/`admin` without a trainer profile).
- **Scoping**: Resolves trainer exclusively from `actor.userId`; never accepts a client-supplied trainer ID.
- **Response (`data`)**:
  - `members_total`: Count of currently assigned members from `v_current_trainer`.
  - `off_plan`: Currently assigned members with an `active` workout plan (`start_date <= gym_today()`, not expired) and `0` completed workouts this week (`v_weekly_completion`), including `last_workout_date`.
  - `plans_ending_soon`: Active workout-plan assignments for currently assigned members (`start_date <= gym_today()`) with `end_date` between `gym_today()` and `gym_today() + 7` days (inclusive).
