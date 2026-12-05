# Workout Plans & Exercise Scheduling API (Module 9)

Base path: `/api/v1`

## Authentication & Permissions

- All endpoints require a valid Bearer access token (`requireAuth`).
- **Workout Plans** (`/workout-plans*`): require `workout_plans.manage` (`owner`, `admin`, `trainer`).
- **Assignments** (`/assignments*`): require `workout_plans.assign` (`owner`, `admin`, `trainer`).
  - Trainers (`!trainers.manage` and not `owner`/`admin`) may only list, assign, update, pause, resume, or end assignments for members **currently assigned to them** in `member_trainer_assignments`.
- **Member Workout** (`/me/workout/today`, `/me/workout/plan`): require `role === "member"` (`403` for non-members) and an active member profile (`manual_status` not `inactive` or `suspended`). Members can only view their own active assignment.

## Trainer Attribution Policy (Hybrid)

- `workout_plans.trainer_id` and `member_workout_plans.assigned_by` are `NOT NULL REFERENCES trainers(id)`.
- **Trainers**: always use their own active `trainers.id` and receive `403 Forbidden` if attempting to attribute to another `trainer_id`.
- **Owner / Admin**: may provide an optional `trainer_id` (validated active trainer), or omit it if they have an active `trainers` profile; if they do not have a trainer profile, `trainer_id` is required (`400 ValidationError`).
- `audit_logs.actor_id` always records the actual authenticated user's `users.id`.

## Assignment Lifecycle & State Transitions

```
active  ──(pause)──▶  paused  ──(resume)──▶  active
  │                     │
  └───────(end)─────────┴───────(end)────▶  ended (terminal)
```

- Only one `active` assignment per member is permitted (`one_active_plan_per_member` partial unique index).
- `POST /assignments` is **all-or-nothing**: if any target member already has an active plan, the transaction rolls back and returns `409 PLAN_ALREADY_ACTIVE` with `error.details.member_ids`.
- `POST /assignments/[id]/resume` checks for another active plan and maps `23505` / `P2002` to `409 PLAN_ALREADY_ACTIVE`.
- `ended` assignments cannot be modified, paused, resumed, or re-ended (`409 Conflict`).

## Addis Ababa Timezone & Localization

- `GET /me/workout/today` computes today's calendar date and ISO weekday (`1 = Monday ... 7 = Sunday`) in `Africa/Addis_Ababa`.
- Language resolves in order: `lang` query param (`en | am | om`) → `Accept-Language` header → user's `preferredLanguage` → `"en"` fallback.

---

## Endpoints (14 Operations)

### 1. `GET /api/v1/workout-plans`
- **Permission**: `workout_plans.manage`
- **Query**: `page`, `page_size` / `limit` (`1..100`, default `25`), `q`, `goal`, `difficulty`, `active` / `is_active`, `trainer_id`, `for_member_id`
- **Response**: `200 OK` paginated list (`data.items`, `data.pagination`)

### 2. `POST /api/v1/workout-plans`
- **Permission**: `workout_plans.manage`
- **Request**:
```json
{
  "name": "Upper / Lower Split",
  "description": "4-day hypertrophy program",
  "goal": "muscle_building",
  "difficulty": "intermediate",
  "duration_weeks": 8,
  "days_per_week": 2,
  "trainer_id": 1,
  "days": [
    {
      "weekday": 1,
      "title": "Upper Body",
      "is_rest": false,
      "exercises": [
        { "exercise_id": 1, "position": 1, "sets": 3, "target_reps": 8, "target_reps_max": 12, "rest_seconds": 90 }
      ]
    },
    { "weekday": 2, "title": "Rest", "is_rest": true, "exercises": [] }
  ]
}
```
- **Validation**: Unique `weekday` (`1..7`) per plan, unique `position` per day, rest days have 0 exercises, non-rest days have `>= 1` exercise, `days_per_week === non-rest days count`, active `exercise_id`s only.
- **Response**: `201 Created` (`data.plan`)
- **Errors**: `400` validation/inactive exercise/missing trainer_id, `401`, `403`, `404` missing target member/trainer, `409` duplicate plan name

### 3. `GET /api/v1/workout-plans/[id]`
- **Permission**: `workout_plans.manage`
- **Response**: `200 OK` (`data.plan`) with ordered `days` and `exercises`

### 4. `PUT /api/v1/workout-plans/[id]`
- **Permission**: `workout_plans.manage`
- **Behavior**: Replaces plan metadata, days, and exercises inside a transaction. Preserves existing `workout_days.id` (by `weekday`) and `workout_day_exercises.id` (by `exercise_id`) so historical `workout_sessions` / `workout_logs` references remain intact.
- **Response**: `200 OK` (`data.plan`)

### 5. `POST /api/v1/workout-plans/[id]/duplicate`
- **Permission**: `workout_plans.manage`
- **Request**: Optional `{ "trainer_id": 1 }`
- **Response**: `201 Created` (`data.plan`) with auto-disambiguated `"<Name> (Copy)"`

### 6. `POST /api/v1/workout-plans/[id]/deactivate`
- **Permission**: `workout_plans.manage`
- **Behavior**: Sets `is_active = false`; existing member assignments continue unaffected.
- **Response**: `200 OK` (`data.plan`)

### 7. `GET /api/v1/assignments`
- **Permission**: `workout_plans.assign` (trainers scoped to their currently assigned members)
- **Query**: `page`, `page_size` / `limit`, `member_id`, `plan_id`, `status` (`active | paused | ended`), `trainer_id`, `start_date_from`, `start_date_to`
- **Response**: `200 OK` paginated (`data.items`, `data.pagination`)

### 8. `POST /api/v1/assignments`
- **Permission**: `workout_plans.assign`
- **Request**: `{ "plan_id": 1, "member_ids": [10, 11], "start_date": "2026-12-02", "end_date": "2027-01-31" }`
- **Response**: `201 Created` (`data.assignments`)
- **Errors**: `400`, `401`, `403`, `404`, `409 PLAN_ALREADY_ACTIVE` (`details.member_ids`)

### 9. `PATCH /api/v1/assignments/[id]`
- **Permission**: `workout_plans.assign`
- **Request**: `{ "start_date"?: "YYYY-MM-DD", "end_date"?: "YYYY-MM-DD" | null }`
- **Response**: `200 OK` (`data.assignment`); `409` if `ended`

### 10. `POST /api/v1/assignments/[id]/pause`
- **Permission**: `workout_plans.assign`
- **Response**: `200 OK` (`data.assignment`); `409` if not `active`

### 11. `POST /api/v1/assignments/[id]/resume`
- **Permission**: `workout_plans.assign`
- **Response**: `200 OK` (`data.assignment`); `409` if not `paused`, or `409 PLAN_ALREADY_ACTIVE`

### 12. `POST /api/v1/assignments/[id]/end`
- **Permission**: `workout_plans.assign`
- **Request**: `{ "end_reason": "Completed program" }`
- **Response**: `200 OK` (`data.assignment`); `409` if already `ended`

### 13. `GET /api/v1/me/workout/today`
- **Permission**: `member`
- **Response**: `200 OK` (`data: { assignment, day, is_rest, completed_today, session_id }`)

### 14. `GET /api/v1/me/workout/plan`
- **Permission**: `member`
- **Response**: `200 OK` (`data: { assignment, plan }`)

---

## Known Differences from `docs/openapi.yaml`

1. **Global response envelope**: All endpoints return `{ success, message, data }` instead of bare OpenAPI schemas.
2. **Validation HTTP status**: Validation errors return `400 VALIDATION_ERROR` (global convention) instead of `422`.
3. **`BigInt` IDs**: Serialized as JSON `string` values rather than JSON `integer`.
4. **Optional `trainer_id` attribution**: Accepted on `POST /workout-plans`, `PUT /workout-plans/[id]`, `POST /workout-plans/[id]/duplicate`, and `POST /assignments` so `owner`/`admin` users without a `trainers` profile can satisfy `NOT NULL REFERENCES trainers(id)` constraints.
5. **`POST /assignments/[id]/end` body field**: Accepts `end_reason` (matching `member_workout_plans.end_reason`) instead of `ReasonInput.reason`.
6. **Extra query filters**: `GET /workout-plans` also supports `difficulty`, `is_active`, `trainer_id`, `for_member_id`, and `limit`; `GET /assignments` also supports `trainer_id`, `start_date_from`, `start_date_to`, and `limit`; read endpoints also support `?lang=en|am|om`.
