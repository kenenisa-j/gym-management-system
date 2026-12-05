# API Coverage Audit Report (Second-Pass Validated)

**Specification:** `docs/openapi.yaml` (OpenAPI 3.1.0, Gym Management System API v1.0.0)  
**Implementation:** `apps/api/src/app/api/v1/`, `apps/api/src/services/`, `apps/api/src/validators/`  
**Database Schema:** `gym_database_v1.2.sql`  
**Audit Type:** Read-only validation (no source files, tests, spec, or database objects modified)  
**Date:** 2026-12-01  

---

## 1. Reconciled Operation Counts & Coverage Metrics

### 1.1 Exact Reconciliation (`68 + 31 = 99` Implemented; `68 + 4 = 72` Spec Operations Covered)
The initial pass reported `72` covered spec operations and `31` unspecified operations against `99` implemented operations (`72 + 31 = 103`, a 4-operation discrepancy). Enumeration of every route confirms the exact source of the `4`-operation difference: **4 implemented operations each serve 2 distinct OpenAPI operations**:
1. `PATCH /api/v1/staff/:id/status` → covers `POST /staff/{id}/disable` **and** `POST /staff/{id}/enable` (`+1`)
2. `GET /api/v1/memberships/me` → covers `GET /me/membership` **and** `GET /me/memberships` (`+1`)
3. `GET /api/v1/payments` → covers `GET /payments` **and** `GET /payments/pending` (`+1`)
4. `GET /api/v1/attendance/busy` → covers `GET /gym/busy` **and** `GET /attendance/busy-hours` (`+1`)

| Metric | Count | Formula / Notes |
| :--- | ---: | :--- |
| **Total specified operations (`docs/openapi.yaml`)** | **148** | Across 19 OpenAPI tags |
| **Total implemented HTTP operations (`apps/api`)** | **99** | `68` mapped to spec + `31` unspecified = `99` |
| **Distinct implemented ops mapped to OpenAPI** | **68** | `4` of which each cover 2 spec ops (`68 + 4 = 72`) |
| **Unspecified implemented operations** | **31** | Extra routes not in `docs/openapi.yaml` |
| **Specified operations functionally covered** | **72 / 148** | **48.6%** functional coverage |
| **Exact path + method functional coverage** | **41 / 148** | **27.7%** (`19` complete core logic + `22` incomplete) |
| **Strict OpenAPI contract compliance** | **0 / 148** | **0.0%** (global `{ success, message, data }` wrapper, `400` vs `422`, `limit` vs `page_size`) |
| **Missing specified operations** | **76 / 148** | **51.4%** unimplemented |

### 1.2 OpenAPI Matching Breakdown (4-Category Classification)
| Category | Count | % of 148 | Definition |
| :--- | ---: | ---: | :--- |
| **1. Exact path + method + complete core logic** | **19** | 12.8% | Matches path, method, auth, and core behavior (differs only in global response envelope) |
| **2. Different path/method, equivalent functionality** | **31** | 20.9% | Equivalent service logic exposed at a different path or HTTP verb |
| **3. Same path + method, incomplete functionality** | **22** | 14.9% | Matches path/method, but missing spec fields, filters, `Idempotency-Key`, PDF output, or business rule |
| **4. Missing implementation** | **76** | 51.4% | Not implemented |
| **Total** | **148** | **100.0%** | |

---

## 2. Coverage Table Grouped by OpenAPI Tag

| OpenAPI Tag | Specified | Cat 1 (Exact Path/Logic) | Cat 2 (Alt Path/Method) | Cat 3 (Incomplete) | Cat 4 (Missing) | Functional Coverage % |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Auth** | 8 | 0 | 3 | 5 | 0 | 100.0% |
| **Me** | 6 | 0 | 4 | 0 | 2 | 66.7% |
| **Member app** | 14 | 0 | 4 | 0 | 10 | 28.6% |
| **Gym** | 2 | 0 | 1 | 0 | 1 | 50.0% |
| **Check-in** | 4 | 0 | 2 | 0 | 2 | 50.0% |
| **Attendance** | 8 | 1 | 4 | 1 | 2 | 75.0% |
| **Members** | 11 | 2 | 3 | 4 | 2 | 81.8% |
| **Memberships** | 16 | 5 | 8 | 3 | 0 | 100.0% |
| **Payments** | 9 | 2 | 2 | 5 | 0 | 100.0% |
| **Finance** | 9 | 0 | 0 | 0 | 9 | 0.0% |
| **Files** | 2 | 0 | 0 | 0 | 2 | 0.0% |
| **Training** | 13 | 1 | 0 | 2 | 10 | 23.1% |
| **Workout plans** | 12 | 0 | 0 | 0 | 12 | 0.0% |
| **Progress** | 6 | 0 | 0 | 0 | 6 | 0.0% |
| **Notifications** | 4 | 0 | 0 | 0 | 4 | 0.0% |
| **Dashboard and reports** | 2 | 0 | 0 | 0 | 2 | 0.0% |
| **Administration** | 12 | 8 | 0 | 1 | 3 | 75.0% |
| **Import** | 6 | 0 | 0 | 0 | 6 | 0.0% |
| **Internal** | 4 | 0 | 0 | 1 | 3 | 25.0% |
| **Total** | **148** | **19** | **31** | **22** | **76** | **48.6%** |

---

## 3. Complete Enumeration of All 99 Implemented Operations

| Group | Count | Mapped to OpenAPI (68) | Unspecified (31) |
| :--- | ---: | :--- | :--- |
| **Health/DB** | 2 | `GET /health` | `GET /db-test` |
| **Auth** | 13 | `POST /auth/login`, `refresh`, `logout`, `activation/request`, `activation/confirm`, `password-reset/request`, `password-reset/confirm`, `change-password`, `GET /auth/me`, `GET /auth/sessions`, `DELETE /auth/sessions/:id` | `POST /auth/register`, `POST /auth/logout-all` |
| **Users** | 8 | `PATCH /users/:id` (self-update maps to `PATCH /me`) | `GET /users`, `GET /users/:id`, `PATCH /users/:id/status`, `POST /users/:id/unlock`, `GET /users/:id/sessions`, `POST /users/:id/sessions/revoke-all`, `DELETE /users/:id/sessions/:sessionId` |
| **Staff/RBAC** | 9 | `GET /staff`, `POST /staff`, `GET /staff/:id`, `PATCH /staff/:id`, `PATCH /staff/:id/status` (covers `disable`+`enable`), `GET /roles`, `PUT /roles/:id/permissions`, `GET /permissions` | `PATCH /staff/:id/role` |
| **Members** | 11 | `GET /members`, `POST /members`, `GET /members/:id`, `PATCH /members/:id`, `PATCH /members/:id/status`, `GET /members/:id/history`, `GET /members/:id/notes`, `POST /members/:id/notes` | `GET /members/me`, `POST /members/:id/activate`, `POST /members/:id/deactivate` |
| **Plans** | 10 | `GET /plans`, `POST /plans`, `PATCH /plans/:id`, `PUT /plans/:id/translations/:lang`, `GET /plans/offers`, `POST /plans/offers`, `PATCH /plans/offers/:offerId` | `GET /plans/:id`, `POST /plans/:id/activate`, `POST /plans/:id/deactivate` |
| **Memberships** | 10 | `GET /memberships`, `POST /memberships`, `GET /memberships/me` (covers `/me/membership`+`/me/memberships`), `GET /memberships/expiring`, `GET /memberships/:id`, `POST /memberships/:id/renew`, `extend`, `cancel`, `freeze`, `unfreeze` | — |
| **Payments** | 11 | `GET /payments` (covers `/payments`+`/payments/pending`), `POST /payments`, `GET /payments/me`, `GET /payments/:id`, `POST /payments/:id/verify`, `void`, `attachments`, `GET /payments/:id/receipt`, `POST /refunds` | `GET /refunds`, `GET /refunds/me` |
| **Attendance** | 12 | `GET /attendance`, `GET /attendance/today`, `GET /attendance/busy` (covers `/gym/busy`+`/attendance/busy-hours`), `GET /attendance/me`, `POST /attendance/qr-token/rotate`, `qr-checkin`, `qr-checkout`, `manual-checkin`, `manual-checkout` | `GET /attendance/me/stats`, `GET /attendance/members/:memberId/stats`, `POST /attendance/auto-close` |
| **Trainers** | 13 | `GET /trainers`, `PATCH /trainers/:id`, `GET /trainers/:id/members`, `POST /trainers/assignments` | `POST /trainers`, `GET /trainers/:id`, `POST /trainers/:id/activate`, `deactivate`, `GET /trainers/:id/stats`, `GET /trainers/assignments`, `POST /trainers/assignments/reassign`, `POST /trainers/assignments/:assignmentId/end`, `GET /trainers/me/assigned` |

---

## 4. Verified Payment Security & Correctness Findings

| # | Item | File & Line | Actual Code Behavior | Classification | Safe Proposed Fix |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 1 | `recordPayment` membership lock | `payments.service.ts:375-427` | `tx.memberships.findUnique` performs a plain `SELECT` without `FOR UPDATE` before summing `existingPayments` and checking `amountCents > remainingCents`. Concurrent requests under `READ COMMITTED` can both pass and over-allocate. | **Confirmed vulnerability** (race condition) | Run `SELECT id FROM memberships WHERE id = $1 FOR UPDATE` inside `prisma.$transaction` before summing payments. |
| 2 | `payment_type` filter | `payments.service.ts:401-407` | Balance check filters `{ membership_id: membershipId, status: { not: "voided" } }` without `payment_type: "membership"`, whereas `v_membership_balance` (`gym_database_v1.2.sql:1024`) filters `py.payment_type = 'membership'`. | **Confirmed correctness issue** | Add `payment_type: "membership"` to the `where` clause at line 402. |
| 3 | `verifyPayment` tx safety | `payments.service.ts:480-521` | `existing` is read *outside* `$transaction` (line 480); `tx.payments.update` updates without locking or filtering `status: "pending"`. Concurrent `verify`/`void` hits `payments_guard` trigger (`P0001`) and returns `500`. | **Confirmed correctness issue** (DB trigger protects data; API returns `500`) | Lock row with `FOR UPDATE` inside `$transaction` or use `updateMany` with `status: "pending"`. |
| 4 | `voidPayment` tx safety | `payments.service.ts:532-575` | `existing` and `refunds` are read *outside* `$transaction` (lines 532–544). Concurrent `createRefund`/`voidPayment` hits `payments_guard` trigger and returns `500`. | **Confirmed correctness issue** | Lock `payments` row with `FOR UPDATE` inside `$transaction` before checking `status` and `refunds`. |
| 5 | `createRefund` tx safety | `payments.service.ts:730-762` | `tx.payments.findUnique` lacks `FOR UPDATE`. DB trigger `refunds_check` (`gym_database_v1.2.sql:470`) *does* lock `FOR UPDATE` and prevents over-refund, but racing requests hit `P0001` and return `500` instead of `400`/`409`. | **Confirmed correctness issue** | Lock `payments` row with `SELECT id FROM payments WHERE id = $1 FOR UPDATE` at the start of `createRefund`'s `$transaction`. |
| 6 | Attachment URL & MIME | `validators/payments.ts:91-98` | `fileUrl` allows any `url()` (including `http://` internal/SSRF URLs); `mimeType` allows `text/html` and `image/svg+xml` (XSS risk). | **Confirmed security / validation gap** | Restrict `fileUrl` to `https://` (or `/files/{id}`) and `mimeType` to `image/jpeg`, `image/png`, `image/webp`, `application/pdf`. |
| 7 | `Decimal(12,2)` bounds | `validators/payments.ts:6-11` | `moneyAmountSchema` validates `> 0` with no upper bound; values `> 9999999999.99` overflow `numeric(12,2)` (`500`). | **Recommended improvement** | Enforce `Number(val) <= 9999999999.99` in `moneyAmountSchema`. |
| 8 | Numeric search range | `payments.service.ts:186` | `BigInt(term)` runs on any all-digit string without checking PostgreSQL `int64` max (`9223372036854775807`), causing `22003` (`500`) on >19-digit queries. | **Confirmed correctness issue** | Guard with `term.length <= 19 && BigInt(term) <= BigInt("9223372036854775807")`. |

---

## 5. Membership Unfreeze Analysis (`docs/openapi.yaml` vs DB & Service)

- **OpenAPI Specification** (`docs/openapi.yaml:2215-2246`):
  - `POST /memberships/{id}/unfreeze` summary: **`End a freeze (extends the end date by the frozen days)`**
  - `x-error-codes`: **`MEMBERSHIP_OVERLAP`** (`409 Conflict`)
- **Database Constraints** (`gym_database_v1.2.sql:337-355`):
  - `membership_freezes` has no trigger that updates `memberships.end_date`.
  - `memberships` enforces `membership_no_overlap` (`EXCLUDE USING gist (member_id WITH =, daterange(start_date, end_date, '[]') WITH &&) WHERE (cancelled_at IS NULL)`).
- **Conclusion**: **Yes — per the OpenAPI specification, `memberships.end_date` (and `duration_days`) must be extended by the number of frozen days on unfreeze**, and the `409 MEMBERSHIP_OVERLAP` error code exists specifically because extending `end_date` can collide with a subsequent/renewed membership. Currently, `unfreezeMembership` in `memberships.service.ts` closes/removes the `membership_freezes` row without extending `end_date`.

---

## 6. Corrected Implementation Roadmap

1. **Pre-Module 8 Hardening**:
   - Apply the 8 Payment security/correctness fixes (`FOR UPDATE` locks, `payment_type` filter, URL/MIME allowlist, `numeric(12,2)` & `int64` bounds).
   - Update `unfreezeMembership` to extend `end_date` by frozen days (handling `membership_no_overlap` -> `409`).
   - Add `Idempotency-Key` support for `POST /members`, `POST /memberships`, `POST /payments`, `POST /refunds`.
2. **Contract Alignment Pass** (can run alongside or before frontend integration):
   - Align OpenAPI path aliases (`/me/*`, `/gym/info`, `/checkin/*`, `/qr`, `/attendance/attempts`, `/membership-plans`, `/special-offers`), `page_size` vs `limit`, `422` vs `400`, and `error` payload shape.
3. **Module 8: Exercise Library & Translations** (`exercises`, `muscle_groups`, `equipment_types`).
4. **Module 9: Workout Plans & Assignments** (`workout_plans`, `workout_days`, `workout_day_exercises`, `member_workout_plans`).
5. **Module 10: Workout Tracking & Progress** (`/me/workout/*`, `/me/workout-sessions/*`, `body_measurements`, `fitness_assessments`, `/trainer/dashboard`).
6. **Module 11: Finance, Expenses & Chapa Online Payments** (`expenses`, `/finance/*`, `/me/online-payments/*`, `/webhooks/chapa`).
7. **Module 12: Files & PDF Receipts** (`/files`, `/files/{id}`, `application/pdf` on `GET /payments/{id}/receipt`).
8. **Module 13: Notifications & Push Tokens** (`notifications`, `/me/push-tokens`).
9. **Module 14: Dashboard, Reports & Administration Completion** (`dashboard/summary`, `reports/{report}`, `settings`, `audit-logs`, `members/{id}/activation-code`, `members/{id}/balance`).
10. **Module 15: Member Excel Import & Internal Cron Jobs** (`imports/*`, `internal/cron/*`).


---

## 7. Post-Audit Recalculated Coverage (Through Module 22)

All figures below reconcile the second-pass baseline (`68` mapped ops covering `72` OpenAPI ops + `31` unspecified = `99` implemented ops) with Modules 8–22 (no overlapping routes):

| Metric | Baseline (Pre-M8) | + M8–M17 | + M19 | + M20 | + M21 | + M22 | Current Total |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Total specified operations (`docs/openapi.yaml`)** | 148 | — | — | — | — | — | **148** |
| **Distinct implemented ops mapped to OpenAPI** | 68 | +59 | +2 | +3 | +6 | +2 | **140** |
| **Specified operations functionally covered** | 72 | +59 | +2 | +3 | +6 | +2 | **144 / 148 (97.3%)** |
| **Partially implemented OpenAPI operations** | — | 0 | 0 | 0 | 0 | 0 | **0** |
| **Unspecified / helper implemented operations** | 31 | 0 | +1 | 0 | 0 | 0 | **32** |
| **Total implemented HTTP operations (`apps/api`)** | 99 | +59 | +3 | +3 | +6 | +2 | **172** |
| **Missing / deferred specified operations** | 76 | -59 | -2 | -3 | -6 | -2 | **4 / 148 (2.7%)** |
| **Strict OpenAPI contract compliance** | 0 | 0 | 0 | 0 | 0 | 0 | **0 / 148 (0.0%)** |

*(Note: `+1` helper operation in Module 19 is `GET /api/v1/files/{id}/content`, which serves HMAC-signed private file downloads.)*

Updated OpenAPI Tag Coverage:
- **Gym**: `2 / 2` (**100.0%**) — `GET /gym/busy` (baseline) + `GET /gym/info` (Module 15).
- **Check-in**: `4 / 4` (**100.0%**) — `2` baseline + `POST /checkin/validate`, `GET /checkin/status` (Module 15).
- **Attendance**: `8 / 8` (**100.0%**) — `6` baseline + `GET /attendance/attempts`, `GET /qr` (Module 15).
- **Members**: `11 / 11` (**100.0%**) — `9` baseline + `POST /members/{id}/activation-code`, `GET /members/{id}/balance` (Module 16).
- **Payments**: `9 / 9` (**100.0%**) — `GET /payments/{id}/receipt` upgraded from JSON to `application/pdf` (Module 16).
- **Finance**: `7 / 9` (**77.8%**) — `GET /expenses` (`listExpenses`), `POST /expenses` (`createExpense`), `PATCH /expenses/{id}` (`updateExpense`), `POST /expenses/{id}/void` (`voidExpense`), `GET /finance/summary` (`getFinanceSummary`), `GET /finance/monthly` (`getFinanceMonthly`), `GET /finance/outstanding` (`listOutstanding`) implemented in Module 17.
- **Files**: `2 / 2` (**100.0%**) — `POST /files` (`uploadFile`), `GET /files/{id}` (`getFileUrl`) implemented in Module 19 (plus `receipt_file_id` linked in expenses).
- **Administration**: `12 / 12` (**100.0%**) — `9` baseline + `GET /settings` (`getSettings`), `PATCH /settings` (`updateSettings`), `GET /audit-logs` (`listAuditLogs`) implemented in Module 20.
- **Import**: `6 / 6` (**100.0%**) — `GET /imports/template` (`downloadImportTemplate`), `POST /imports` (`previewImport`), `GET /imports` (`listImports`), `GET /imports/{id}` (`getImport`), `POST /imports/{id}/commit` (`commitImport`), `POST /imports/{id}/undo` (`undoImport`) implemented in Module 21.
- **Training**: `13 / 13` (**100.0%**) — `9` Exercise Library (Module 8) + `1` `GET /trainer/dashboard` (Module 14) + `3` baseline trainer endpoints.
- **Workout plans**: `12 / 12` (**100.0%**) — all 12 operations implemented in Module 9.
- **Member app**: `12 / 14` (**85.7%**) — `4` baseline + `2` Module 9 + `3` Module 10 + `3` Module 11.
- **Progress**: `6 / 6` (**100.0%**) — `1` Module 10 + `5` Module 11.
- **Notifications**: `4 / 4` (**100.0%**) — all 4 operations implemented in Module 12.
- **Me**: `6 / 6` (**100.0%**) — `4` baseline + `2` Module 12.
- **Internal**: `4 / 4` (**100.0%**) — `1` baseline (`/health`) + `1` Module 12 (`/internal/cron/expiry-notifications`) + `GET /internal/cron/auto-close-visits` (`cronAutoClose`) and `GET /internal/cron/cleanup` (`cronCleanup`) implemented in Module 22.
- **Dashboard and reports**: `2 / 2` (**100.0%**) — `GET /dashboard/summary`, `GET /reports/{report}` implemented in Module 13.

### Remaining 4 Deferred OpenAPI Operations (Chapa / Online Payments)
1. **Member app (2):** `POST /api/v1/me/online-payments` (`startMyOnlinePayment`), `GET /api/v1/me/online-payments/{tx_ref}` (`getMyOnlinePayment`)
2. **Finance (2):** `GET /api/v1/online-payments` (`listOnlinePayments`), `POST /api/v1/webhooks/chapa` (`chapaWebhook`)

### Contract Notes
- **Strict OpenAPI compliance remains `0 / 148` (`0.0%`):** Routes use the repo-wide `{ success, message, data }` response envelope, `400` (`VALIDATION_ERROR`) instead of `422`, `BigInt`/`Decimal` string serialization, and `{ items, pagination }` paging structure.
