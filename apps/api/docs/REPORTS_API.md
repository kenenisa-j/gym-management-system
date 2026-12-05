# Reports & Analytics API (Module 13)

Base path: `/api/v1`

## Authentication & Permissions

- **`GET /api/v1/dashboard/summary`**: Requires at least one of `members.read`, `attendance.view`, or `finance.view`. Sections the caller is not permitted to see are omitted:
  - `members.read` → `members`, `new_registrations_this_month`, `expiring`, `recent_registrations`
  - `attendance.view` → `attendance`, `recent_checkins`
  - `finance.view` → `money`, `recent_payments` (owner only by default seed)
- **`GET /api/v1/reports/[report]`**: Requires `reports.view` (`owner`, `admin`). Exporting `csv`, `xlsx`, or `pdf` additionally requires `reports.export`.

## Timezone & Monetary Precision

- All date filters (`from`, `to`), "today", and "this month" boundaries use `Africa/Addis_Ababa`.
- When `from` or `to` is omitted on `GET /reports/[report]`, the default range is the current month-to-date in `Africa/Addis_Ababa`.
- All ETB monetary totals are computed via PostgreSQL `Decimal` aggregations and integer-cent arithmetic (`"0.00"`).

---

## Endpoints (2 Operations)

### 1. Staff Dashboard Summary
- **Method & Path**: `GET /api/v1/dashboard/summary`
- **Permissions**: Any of `members.read | attendance.view | finance.view`
- **Response**: `200 OK` (`data` with permission-filtered sections)

### 2. Run & Export Report
- **Method & Path**: `GET /api/v1/reports/[report]`
- **Permissions**: `reports.view` (`+ reports.export` when `format !== "json"`)
- **Supported `[report]` values**:
  `registrations`, `memberships`, `revenue`, `payments`, `expenses`, `profit`, `attendance`, `trainer-performance`, `workout-completion`, `consistency`, `measurement-changes`
- **Query Parameters**:
  - `from` (`YYYY-MM-DD`, optional)
  - `to` (`YYYY-MM-DD`, optional, `>= from`)
  - `format`: `json` (default) | `csv` | `xlsx` | `pdf`
- **Responses**:
  - `format=json`: `200 OK` `{ success, message, data: { name, from, to, columns, rows, totals } }`
  - `format=csv`: `text/csv; charset=utf-8` (RFC-4180 + formula-injection neutralization)
  - `format=xlsx`: `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` (ExcelJS)
  - `format=pdf`: `application/pdf` (PDFKit)
  - Errors: `400` invalid dates/format, `401`, `403`, `404` unknown report name
