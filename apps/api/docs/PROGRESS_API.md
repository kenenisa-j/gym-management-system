# Fitness Assessments & Progress Tracking API (Module 11)

Base path: `/api/v1`

## Authentication & Permissions

- All endpoints require a valid Bearer access token (`requireAuth`).
- **Member endpoints** (`/me/progress/*`): require `role === "member"` (`403` for non-members) and an active member profile (`manual_status` not `inactive` or `suspended`). Members can only read their own progress data.
- **Staff endpoints** (`/members/[id]/{measurements,assessments,progress/strength}`):
  - `GET`: requires `progress.read` (`owner`, `admin`, `trainer`).
  - `POST`: requires `progress.write` (`owner`, `trainer` — `admin` does not have `progress.write`).
  - Non-manager trainers (`!trainers.manage` and not `owner`/`admin`) may only read or record progress for members **currently assigned to them** in `member_trainer_assignments`.

## Trainer Attribution & Append-Only History

- Both `body_measurements` and `fitness_assessments` are append-only historical records (no `PATCH` or `DELETE` endpoints).
- On `POST /members/[id]/measurements`, `recorded_by` is always set to `actor.userId`.
- On `POST /members/[id]/assessments`, `trainer_id` follows the hybrid attribution policy:
  - Trainers always use their own active `trainers.id` and cannot attribute to another trainer (`403`).
  - Owner/admin with an active trainer profile defaults to their own profile; without one, `trainer_id` is required (`400`).
- Writing new measurements or assessments for `inactive` or `suspended` members is rejected (`400`), while `progress.read` queries remain available for historical review.

## Consistency Calculation (`GET /me/progress/consistency`)

- Uses `Africa/Addis_Ababa` calendar dates (`getGymTodayDate`).
- `weekly`: 12 Monday-aligned weeks (`week_start`, `planned`, `completed`) ending with the current week.
- `total_completed`: total count of `completed` `workout_sessions` for the member.
- `last_workout_date`: `session_date` of the latest completed session (`null` if none).
- `missed_days_last_30`: counts scheduled non-rest weekdays (`workout_days` where `is_rest = false`) within the member's active `member_workout_plans` assignment over the last 30 calendar days (`[today - 29, today]`, clamped to `[start_date, end_date]`) that have no `completed` workout session. Returns `0` when no active assignment applies. Rest days are never counted as missed.

---

## Endpoints (8 Operations)

### 1. List My Body Measurements
- **Method & Path**: `GET /api/v1/me/progress/measurements`
- **Permission**: `member`
- **Response**: `200 OK` (`data.measurements`, ordered by `measured_on DESC, id DESC`)

### 2. Get My Strength Progress
- **Method & Path**: `GET /api/v1/me/progress/strength`
- **Permission**: `member`
- **Query**: `exercise_id` (required positive int), `from` (`YYYY-MM-DD`), `to` (`YYYY-MM-DD`, `>= from`)
- **Response**: `200 OK` (`data.points` from `v_strength_progress`: `session_date`, `best_weight_kg`, `total_reps`, `sets_done`)

### 3. Get My Workout Consistency
- **Method & Path**: `GET /api/v1/me/progress/consistency`
- **Permission**: `member`
- **Response**: `200 OK` (`data: { weekly, total_completed, last_workout_date, missed_days_last_30 }`)

### 4. List Member Body Measurements
- **Method & Path**: `GET /api/v1/members/[id]/measurements`
- **Permission**: `progress.read` (trainers scoped to currently assigned members)
- **Response**: `200 OK` (`data.measurements`)

### 5. Record Member Body Measurement
- **Method & Path**: `POST /api/v1/members/[id]/measurements`
- **Permission**: `progress.write` (trainers scoped to currently assigned members)
- **Request Body**: At least one positive metric (`weight_kg`, `height_cm`, `chest_cm`, `waist_cm`, `arm_cm`, `thigh_cm`, or `body_fat_pct` `2..70`), optional `measured_on` (`YYYY-MM-DD`), optional `notes`
- **Response**: `201 Created` (`data.measurement`)

### 6. Get Member Strength Progress
- **Method & Path**: `GET /api/v1/members/[id]/progress/strength`
- **Permission**: `progress.read` (trainers scoped to currently assigned members)
- **Query**: `exercise_id` (required), `from?`, `to?`
- **Response**: `200 OK` (`data.points`)

### 7. List Member Fitness Assessments
- **Method & Path**: `GET /api/v1/members/[id]/assessments`
- **Permission**: `progress.read` (trainers scoped to currently assigned members)
- **Response**: `200 OK` (`data.assessments`, ordered by `assessed_on DESC, id DESC`)

### 8. Record Member Fitness Assessment
- **Method & Path**: `POST /api/v1/members/[id]/assessments`
- **Permission**: `progress.write` (trainers scoped to currently assigned members)
- **Request Body**: `{ "summary": "...", "goals"?: "...", "assessed_on"?: "YYYY-MM-DD", "trainer_id"?: 1 }`
- **Response**: `201 Created` (`data.assessment`)

---

## Known Differences from `docs/openapi.yaml`

1. **Global response envelope**: All responses use `{ success, message, data }` instead of bare OpenAPI arrays/objects.
2. **Validation HTTP status**: Validation errors return `400 VALIDATION_ERROR` instead of `422`.
3. **`BigInt` IDs**: Serialized as JSON `string`s instead of JSON `integer`s.
4. **Optional `trainer_id` on `POST /members/[id]/assessments`**: Accepted for `owner` callers who do not have a `trainers` profile row.
