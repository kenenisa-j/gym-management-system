# Membership Plans API (`apps/api`)

All endpoints use prefix `/api/v1` and return the standard JSON envelope (`success`, `message`, `data` / `error`). Currency is `ETB`.

---

## 1. Plans Endpoints (`/api/v1/plans`)

| Method | Path | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/plans` | Authenticated (`plans.manage` or `memberships.manage` to see inactive) | List/search/filter/sort/paginate membership plans |
| `POST` | `/api/v1/plans` | `plans.manage` | Create a membership plan (`durationDays >= 1`, `price >= 0` ETB) |
| `GET` | `/api/v1/plans/:id` | Authenticated (`plans.manage` or `memberships.manage` if inactive) | Get plan details with optional `?lang=en|am|om` localization |
| `PATCH` | `/api/v1/plans/:id` | `plans.manage` | Update plan details (never modifies existing `memberships` snapshots) |
| `POST` | `/api/v1/plans/:id/activate` | `plans.manage` | Activate a plan (`is_active = true`) |
| `POST` | `/api/v1/plans/:id/deactivate` | `plans.manage` | Deactivate a plan (`is_active = false`) |
| `PUT` | `/api/v1/plans/:id/translations/:lang` | `plans.manage` | Upsert Amharic (`am`) or Afan Oromo (`om`) plan translation |

---

## 2. Special Offers Endpoints (`/api/v1/plans/offers`)

| Method | Path | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/plans/offers` | Authenticated (`plans.manage` or `memberships.manage` to see inactive) | List/filter/paginate special offers |
| `POST` | `/api/v1/plans/offers` | `plans.manage` | Create a special offer (either `discountPercent` OR `discountAmount`, `endsOn >= startsOn`) |
| `PATCH` | `/api/v1/plans/offers/:offerId` | `plans.manage` | Update offer name, date window, or active flag |

---

## 3. Business & Integrity Rules
- Plan updates never alter existing `memberships` rows because `memberships` stores `plan_name`, `duration_days`, and `price_charged` snapshots.
- Deactivated plans are hidden from non-management users (`404 NOT_FOUND` on direct lookup, excluded from `GET /api/v1/plans`).
- `membership_plan_translations` only accepts `am` and `om` (`en` lives on `membership_plans`).
- All mutations are logged to `audit_logs`.
