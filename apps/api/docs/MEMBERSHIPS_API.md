# Member Subscriptions API (`apps/api`)

All endpoints use prefix `/api/v1`, `Africa/Addis_Ababa` calendar dates, and `ETB` currency.

---

## Endpoints (`/api/v1/memberships`)

| Method | Path | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/memberships` | `memberships.manage` or `members.read` | List/filter/sort/paginate subscriptions (trainers scoped to assigned members) |
| `POST` | `/api/v1/memberships` | `memberships.manage` | Assign an active plan to a member (snapshots plan & price; `plans.manage` required for `priceOverride`) |
| `GET` | `/api/v1/memberships/me` | Authenticated | List the authenticated member's own subscriptions & balances |
| `GET` | `/api/v1/memberships/expiring` | `memberships.manage` or `members.read` | List expiring memberships from `v_expiring_memberships` (`?days=7`) |
| `GET` | `/api/v1/memberships/:id` | `memberships.manage`, `members.read` (trainer-scoped), or self | Get subscription details, freezes, events, and `v_membership_balance` |
| `POST` | `/api/v1/memberships/:id/renew` | `memberships.manage` | Renew a non-cancelled membership (defaults `startDate` to `max(gymToday, oldEnd + 1)`) |
| `POST` | `/api/v1/memberships/:id/extend` | `memberships.manage` | Extend `endDate` and `durationDays` with a required `reason` |
| `POST` | `/api/v1/memberships/:id/cancel` | `memberships.manage` | Cancel membership with required `reason` |
| `POST` | `/api/v1/memberships/:id/freeze` | `memberships.manage` | Freeze membership for a date range (`freezeStart`, optional `freezeEnd`, `reason`) |
| `POST` | `/api/v1/memberships/:id/unfreeze` | `memberships.manage` | Close an active freeze on `unfreezeDate` (defaults to `gymToday`) and extend `endDate` & `durationDays` by frozen days (`409 MEMBERSHIP_OVERLAP` on overlap) |

---

## Business & Integrity Rules
- **Snapshots**: `plan_name`, `duration_days`, and `price_charged` are copied at assignment/renewal time and never affected by future plan edits.
- **No Overlap**: Non-cancelled memberships for the same member cannot overlap (`membership_no_overlap` inclusive `daterange` exclusion constraint -> `409 CONFLICT`).
- **Financial Separation**: Assigning or renewing a membership never fabricates `payments` rows; `balance` is computed live from `v_membership_balance`.
- **Audit & Events**: Every mutation writes to both `membership_events` and `audit_logs` inside the same database transaction.
