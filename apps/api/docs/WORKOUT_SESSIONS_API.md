# Workout Sessions & Exercise Logging API (Module 10)

Base path: `/api/v1`

## Authentication & Permissions

- All endpoints require a valid Bearer access token (`requireAuth`).
- **Member endpoints** (`/me/workout-sessions*`): require `role === "member"` (`403` for non-members) and an active member profile (`manual_status` not `inactive` or `suspended`). Members can only read and sync their own sessions.
- **Staff progress endpoint** (`GET /members/[id]/workout-sessions`): requires `progress.read` (`owner`, `admin`, `trainer`). Non-manager trainers may only view sessions for members currently assigned to them in `member_trainer_assignments`.

## Whole-Session Offline Synchronization (`PUT /me/workout-sessions/[client_id]`)

- The mobile client generates a UUID `client_id` when a workout starts and uploads the complete session payload (`exercises` + `sets`) on each sync.
- **First upload** creates the `workout_sessions` row and returns **`201 Created`**.
- **Repeated upload** for an `in_progress` session owned by the same member replaces `workout_logs` and `set_logs` atomically inside `prisma.$transaction` and returns **`200 OK`**.
- **Concurrent uploads** with the same `client_id` are serialized via `SELECT ... FOR UPDATE` and `UNIQUE (client_id)` conflict recovery so duplicates are never created.
- **Cross-member protection**: if `client_id` belongs to another member, the server returns **`403 Forbidden`** without modifying or exposing it.

## Session Status Lifecycle & Terminal Idempotency

- Allowed statuses: `in_progress`, `completed`, `abandoned`.
- `completed` requires `finished_at` (`>= started_at`), enforced by both Zod validation and DB check constraints (`session_finish_consistent`, `session_time_order`).
- `duration_seconds` is computed automatically by PostgreSQL (`GENERATED ALWAYS AS ... STORED`) and is never written by the API.
- **Terminal sessions (`completed` / `abandoned`)**:
  - Attempting to transition to a different status (e.g., `completed -> in_progress`) returns **`409 Conflict`**.
  - Retrying an identical terminal status (`completed -> completed` or `abandoned -> abandoned`) is treated as a safe **idempotent no-op** (`200 OK`), returning the existing session without mutating historical logs.

## Exercise & Set Snapshots

- `workout_logs` stores `exercise_name`, `target_sets`, `target_reps`, `target_weight_kg`, and `rest_seconds` snapshots so workout history survives future edits to the Exercise Library or Workout Plans.
- `workout_logs` has no `client_id` column; `set_logs` has a globally unique UUID `client_id` (`UNIQUE (workout_log_id, set_number)`).
- When `source_day_exercise_id` is supplied, the server verifies it exists, matches `exercise_id`, and belongs to `day_id` (if provided).

## Timezone Behavior

- If `session_date` is omitted on `PUT`, it is derived from `started_at` in `Africa/Addis_Ababa`.

---

## Endpoints (4 Operations)

### 1. List My Workout Sessions
- **Method & Path**: `GET /api/v1/me/workout-sessions`
- **Permission**: `member`
- **Query**: `page`, `page_size` / `limit` (`1..100`, default `25`), `from` (`YYYY-MM-DD`), `to` (`YYYY-MM-DD`, `>= from`)
- **Response**: `200 OK` paginated `WorkoutSessionSummary` list (`id`, `client_id`, `session_date`, `status`, `duration_seconds`, `day_title`, `exercise_count`, `set_count`)

### 2. Upsert My Workout Session (Create or Replace)
- **Method & Path**: `PUT /api/v1/me/workout-sessions/[client_id]`
- **Permission**: `member`
- **Path Param**: `client_id` (UUID)
- **Request Body**:
```json
{
  "assignment_id": 12,
  "day_id": 5,
  "started_at": "2026-11-20T06:00:00Z",
  "finished_at": "2026-11-20T06:48:00Z",
  "status": "completed",
  "exercises": [
    {
      "exercise_id": 1,
      "source_day_exercise_id": 8,
      "position": 1,
      "exercise_name": "Bench Press",
      "target_sets": 3,
      "target_reps": 10,
      "rest_seconds": 90,
      "sets": [
        {
          "client_id": "0b6c2a8e-3f0e-4c64-9d0c-6a0b0f3c1a01",
          "set_number": 1,
          "reps_done": 10,
          "weight_kg": 60.0,
          "is_completed": true,
          "completed_at": "2026-11-20T06:05:00Z"
        }
      ]
    }
  ]
}
```
- **Response**: `201 Created` (first upload) or `200 OK` (replacement) with `{ session }`
- **Errors**: `400` validation/missing exercise/day mismatch, `401`, `403` non-member or foreign `client_id`/`assignment_id`, `404` missing assignment/day, `409` invalid terminal transition or conflicting set `client_id`

### 3. Get My Workout Session by ID
- **Method & Path**: `GET /api/v1/me/workout-sessions/[id]`
- **Permission**: `member`
- **Path Param**: `id` (positive BigInt)
- **Response**: `200 OK` (`data.session`) with ordered `exercises` (`position asc`) and `sets` (`set_number asc`); `404` if not found or owned by another member

### 4. List Member Workout Sessions (Staff)
- **Method & Path**: `GET /api/v1/members/[id]/workout-sessions`
- **Permission**: `progress.read` (non-manager trainers scoped to currently assigned members)
- **Path Param**: `id` (positive BigInt member ID)
- **Query**: `page`, `page_size` / `limit` (`1..100`, default `25`)
- **Response**: `200 OK` paginated `WorkoutSessionSummary` list

---

## Known Differences from `docs/openapi.yaml`

1. **Global response envelope**: All responses use `{ success, message, data }` instead of bare OpenAPI schemas.
2. **Validation HTTP status**: Validation errors return `400 VALIDATION_ERROR` instead of `422`.
3. **`BigInt` IDs**: Serialized as JSON `string`s instead of JSON `integer`s.
4. **Next.js dynamic segment sharing**: `GET /api/v1/me/workout-sessions/[id]` and `PUT /api/v1/me/workout-sessions/[client_id]` share `src/app/api/v1/me/workout-sessions/[id]/route.ts` (Next.js App Router requires a single slug name per path level; `GET` validates BigInt `id` and `PUT` validates UUID `client_id`).
5. **Additional query alias**: `limit` is accepted alongside `page_size`.
