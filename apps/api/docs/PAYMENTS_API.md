# Payments & Refunds API (`apps/api`)

All endpoints use prefix `/api/v1`, exact integer-cents (`BigInt`) ETB arithmetic, and PostgreSQL triggers for gapless sequential `receipt_no` and append-only financial integrity.

---

## 1. Payments Endpoints (`/api/v1/payments`)

| Method | Path | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/payments` | `payments.record`, `payments.verify`, `payments.void`, `payments.refund`, or `finance.view` | List/search/filter/sort/paginate payments |
| `POST` | `/api/v1/payments` | `payments.record` (`payments.verify` also needed if `verifyImmediately: true`) | Record a payment (`cash`, `bank_transfer`, `telebirr`, `online`) |
| `GET` | `/api/v1/payments/me` | Authenticated | List authenticated member's own payments |
| `GET` | `/api/v1/payments/:id` | Staff payment/finance permission or owning member | Get payment details, attachments, and refunds |
| `POST` | `/api/v1/payments/:id/verify` | `payments.verify` | Verify a `pending` payment (`status -> verified`) |
| `POST` | `/api/v1/payments/:id/void` | `payments.void` | Void a non-refunded payment with required `reason` |
| `GET` | `/api/v1/payments/:id/receipt` | Staff payment/finance permission or owning member | Get structured receipt + `v_membership_balance` |
| `POST` | `/api/v1/payments/:id/attachments` | `payments.record` | Attach receipt/transfer screenshot metadata |

---

## 2. Refunds Endpoints (`/api/v1/refunds`)

| Method | Path | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/refunds` | `payments.refund`, `finance.view`, or `payments.record` | List/filter/paginate refunds |
| `POST` | `/api/v1/refunds` | `payments.refund` | Approve & record partial or full refund against a `verified` payment |
| `GET` | `/api/v1/refunds/me` | Authenticated | List authenticated member's own refunds |

---

## 3. Financial Integrity Rules
- **No `payment_allocations` table**: Payments link directly to `memberships.id`; balances are computed by PostgreSQL `v_membership_balance`.
- **Over-allocation prevention**: Membership payments cannot exceed remaining unpaid balance (`price_charged - prepaid_amount - net_non_voided_payments`).
- **Duplicate reference prevention**: `(method, reference_no)` must be unique among non-voided payments (`payments_reference_key`).
- **Refund limits**: Only `verified` payments can be refunded, and cumulative refunds can never exceed `payment.amount` (enforced in service transaction + DB trigger `refunds_check`).
- **Append-only**: Payments and refunds cannot be deleted; voided payments are final; payments with refunds cannot be voided.
