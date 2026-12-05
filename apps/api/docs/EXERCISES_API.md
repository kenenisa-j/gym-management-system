# Exercise Library API (Module 8)

Base path: `/api/v1`

## Authentication & Permissions

- All endpoints require a valid Bearer access token (`requireAuth`).
- Write and translation endpoints require the `exercises.manage` permission (`requirePermission(request, "exercises.manage")`).
- Inactive exercises (`is_active = false`) are hidden from non-managers (`exercises.manage` or `workout_plans.manage`) in both list and detail responses.

## Localization (`en`, `am`, `om`)

- Read endpoints resolve language in priority order:
  1. `lang` query parameter (`en | am | om`)
  2. `Accept-Language` request header (`en | am | om`)
  3. Authenticated user's `preferredLanguage`
  4. Default `"en"`
- Translation `PUT` endpoints accept only `am` or `om` in `[lang]` (English base values are stored directly on the primary records).
- Missing translations fall back to English base names and instructions.

---

## Endpoints

### 1. List Exercises
- **Method & Path**: `GET /api/v1/exercises`
- **Permission**: Authenticated (`requireAuth`)
- **Query Parameters**:
  - `page` (integer `>= 1`, default `1`)
  - `page_size` or `limit` (integer `1..100`, default `25`)
  - `q` (string, max `120` chars — case-insensitive name search)
  - `muscle_id` (SmallInt `1..32767` — matches primary or secondary muscle)
  - `equipment_id` (SmallInt `1..32767`)
  - `difficulty` (`beginner | intermediate | advanced`)
  - `exercise_type` (`strength | cardio | mobility`)
  - `active` (`"true" | "false"` — honored only for users with `exercises.manage` or `workout_plans.manage`; non-managers always receive active exercises only)
  - `lang` (`en | am | om`)
- **Response**: `200 OK` paginated envelope (`data.items`, `data.pagination`)

### 2. Create Exercise
- **Method & Path**: `POST /api/v1/exercises`
- **Permission**: `exercises.manage`
- **Request Body**:
  - `name` (string, `2..120` chars, case-insensitively unique)
  - `primary_muscle_id` (SmallInt `1..32767`)
  - `secondary_muscle_ids` (optional array of unique SmallInt IDs, max `20`, cannot include `primary_muscle_id`)
  - `equipment_id` (SmallInt `1..32767`)
  - `exercise_type` (optional, default `"strength"`)
  - `difficulty` (optional, default `"beginner"`)
  - `instructions` (optional string, max `2000` chars, or `null`)
  - `is_active` (optional boolean, default `true`)
- **Response**: `201 Created` (`data.exercise`)
- **Errors**: `400` validation error, `401`, `403`, `404` missing muscle/equipment, `409` duplicate exercise name

### 3. Get Exercise by ID
- **Method & Path**: `GET /api/v1/exercises/[id]`
- **Permission**: Authenticated (`requireAuth`)
- **Path Params**: `id` (positive BigInt)
- **Query / Headers**: `lang` query param or `Accept-Language`
- **Response**: `200 OK` (`data.exercise`)
- **Errors**: `400` invalid ID, `401`, `404` not found (or inactive for non-managers)

### 4. Update Exercise (including Activation / Deactivation)
- **Method & Path**: `PATCH /api/v1/exercises/[id]`
- **Permission**: `exercises.manage`
- **Path Params**: `id` (positive BigInt)
- **Request Body**: Partial update of `createExerciseSchema` fields (at least one field required; `is_active` toggles active/inactive status)
- **Response**: `200 OK` (`data.exercise`)
- **Errors**: `400` invalid ID or validation error, `401`, `403`, `404` missing exercise/muscle/equipment, `409` duplicate exercise name

### 5. Upsert Exercise Translation
- **Method & Path**: `PUT /api/v1/exercises/[id]/translations/[lang]`
- **Permission**: `exercises.manage`
- **Path Params**: `id` (positive BigInt), `lang` (`am | om`)
- **Request Body**: `name` (`1..120` chars), `instructions` (optional, max `2000` chars, or `null`)
- **Response**: `200 OK` (`data.translation`)
- **Errors**: `400` invalid ID/lang/body, `401`, `403`, `404` exercise not found

### 6. List Muscle Groups
- **Method & Path**: `GET /api/v1/muscle-groups`
- **Permission**: Authenticated (`requireAuth`)
- **Query / Headers**: `lang` query param or `Accept-Language`
- **Response**: `200 OK` (`data.muscleGroups`)

### 7. Upsert Muscle Group Translation
- **Method & Path**: `PUT /api/v1/muscle-groups/[id]/translations/[lang]`
- **Permission**: `exercises.manage`
- **Path Params**: `id` (positive SmallInt), `lang` (`am | om`)
- **Request Body**: `name` (`1..100` chars)
- **Response**: `200 OK` (`data.translation`)
- **Errors**: `400` invalid ID/lang/body, `401`, `403`, `404` muscle group not found

### 8. List Equipment Types
- **Method & Path**: `GET /api/v1/equipment-types`
- **Permission**: Authenticated (`requireAuth`)
- **Query / Headers**: `lang` query param or `Accept-Language`
- **Response**: `200 OK` (`data.equipmentTypes`)

### 9. Upsert Equipment Type Translation
- **Method & Path**: `PUT /api/v1/equipment-types/[id]/translations/[lang]`
- **Permission**: `exercises.manage`
- **Path Params**: `id` (positive SmallInt), `lang` (`am | om`)
- **Request Body**: `name` (`1..100` chars)
- **Response**: `200 OK` (`data.translation`)
- **Errors**: `400` invalid ID/lang/body, `401`, `403`, `404` equipment type not found
