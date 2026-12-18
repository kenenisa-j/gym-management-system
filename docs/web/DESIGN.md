# Gym Management System — Web Design System (`apps/web`)

> **Source of Truth Alignment:** All CSS tokens in this specification map to `apps/web/src/app/globals.css`. Permission codes and backend behavior are strictly cross-checked against [API_NOTES.md](./API_NOTES.md).

---

## 1. Visual Identity & Theme Tokens

### Light & Dark Mode Strategy
- **Implementation:** CSS custom properties on `:root` (Light Mode default) and `.dark` / `[data-theme="dark"]` (explicit toggle) with `@media (prefers-color-scheme: dark)` fallback when `:root:not(.light):not([data-theme="light"])` is active.
- **Tailwind Integration:** Exposed via `@theme inline` in `apps/web/src/app/globals.css` (`bg-gms-canvas`, `bg-gms-surface`, `text-gms-primary`, `text-gms-secondary`, `border-gms-border`, `bg-gms-brand`, etc.) plus Tailwind v4 `@custom-variant dark`.
- **Login Route Preservation:** The unauthenticated `/login` split-screen keeps its standalone dark navy brand panel (`#07142b` to `#0d2347`) and cool `#f4f7fb` sign-in card aesthetic.

### Color Palette

| Token (`globals.css`) | Light Value | Dark Value | Intended Usage |
|---|---|---|---|
| `--gms-bg-canvas` | `#f4f7fb` | `#09111f` | Main application canvas behind cards and tables |
| `--gms-bg-surface` | `#ffffff` | `#0f1a2e` | Cards, panels, modals, dropdowns, data tables |
| `--gms-bg-surface-muted` | `#f8fafc` | `#162238` | Table headers, grouped callouts, subtle insets |
| `--gms-bg-surface-hover` | `#f1f5f9` | `#1d2b45` | Row hover, secondary button hover |
| `--gms-bg-header` | `rgba(255, 255, 255, 0.96)` | `rgba(15, 26, 46, 0.94)` | Sticky 64px top header bar |
| `--gms-sidebar-from` | `#0b172a` | `#071020` | Sidebar vertical gradient top stop |
| `--gms-sidebar-to` | `#0f1d36` | `#0b172a` | Sidebar vertical gradient bottom stop |
| `--gms-nav-active` | `#2563eb` | `#2563eb` | Active navigation item pill background |
| `--gms-nav-inactive` | `#cbd5e1` | `#cbd5e1` | Inactive sidebar item icon and label text |
| `--gms-brand-primary` | `#2563eb` | `#3b82f6` | Primary buttons, focus accents, links |
| `--gms-border` | `#e2e8f0` | `#1e293b` | Card borders, top bar bottom divider, table rows |
| `--gms-border-strong` | `#cbd5e1` | `#334155` | Inputs, checkboxes, stronger interactive outlines |
| `--gms-text-primary` | `#0f172a` | `#f1f5f9` | Headings, primary metrics, table primary cells |
| `--gms-text-secondary` | `#64748b` | `#94a3b8` | Subtitles, metadata labels, helper copy |
| `--gms-status-positive` | `#10b981` | `#10b981` | Active memberships, verified payments, positive delta |
| `--gms-status-warning` | `#f59e0b` | `#f59e0b` | Pending payments, expiring soon, frozen state |
| `--gms-status-danger` | `#ef4444` | `#ef4444` | Overdue/voided/rejected state, destructive confirms |
| `--gms-badge-notification` | `#ef4444` | `#ef4444` | Unread notification counter badge |

---

## 2. Typography, Spacing, Borders, Radii & Shadows

### Typography
- **Font Stack:** System UI sans (`font-sans` via Tailwind defaults: `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`) and `font-mono` for permission codes, IDs, receipt numbers, and tabular numbers.
- **Scale:**
  - **Page title (`PageHeader`):** `1.5rem` (`24px`), `font-semibold` (`600`), tight tracking (`-0.02em`), line-height `1.25`.
  - **Section / card heading:** `1rem` (`16px`), `font-semibold` (`600`).
  - **Body & table cells:** `0.875rem` (`14px`), `font-normal` (`400`), line-height `1.5`.
  - **Metadata / captions / nav group headers:** `0.75rem` (`12px`), `font-medium` (`500`) or `uppercase tracking-wider` (`0.6875rem` / `11px` for sidebar group headings).
- **Numeric Formatting:** Always apply `tabular-nums` to currency (`MoneyText`), dates (`DateText`), KPI counters, and table numeric columns. Never convert `"1500.00"` money strings with `Number` or `parseFloat` for arithmetic ([AGENT_RULES.md](./AGENT_RULES.md) Rule 7).

### Layout & Spacing Scale
- **Base spacing unit:** `4px` (`0.25rem`).
- **Sidebar width (`--gms-sidebar-width`):** `240px` fixed on desktop (`lg:` and above); slide-over drawer (`max-w-[280px]`) on tablet/mobile.
- **Top header height (`--gms-topbar-height`):** `64px` (`h-16`) sticky top bar with `1px solid var(--gms-border)` bottom border.
- **Main content padding:** `px-4 py-6` (mobile), `sm:px-6` (tablet), `lg:px-8 py-6` (desktop); max content width `1440px` (`--gms-content-max-width`).
- **Card internal padding:** `p-5` (`20px`) or `p-6` (`24px`), vertical section gap `gap-6` (`24px`).

### Borders, Radii & Shadows
- **Border standard:** `1px solid var(--gms-border)` across cards, top header, data tables, and inputs.
- **Border radii:**
  - Small controls (`--gms-radius-sm`: `8px` / `rounded-lg`): buttons, inputs, status pills, active sidebar links (`10px`/`12px`).
  - Cards & panels (`--gms-radius-md` / `--gms-radius-lg`: `12px`–`16px` / `rounded-xl`–`rounded-2xl`): dashboard cards, tables, dialogs, sidebar promo widget.
  - Full pills (`--gms-radius-full`: `9999px`): notification count badges, status dots, initials avatars.
- **Elevation:**
  - Cards (`--gms-shadow-card`): subtle ambient shadow (`0 1px 2px rgba(15, 23, 42, 0.05), 0 4px 12px rgba(15, 23, 42, 0.03)`).
  - Dropdowns & modals (`--gms-shadow-popover`): crisp floating elevation (`0 10px 25px -5px rgba(15, 23, 42, 0.12)`).

---

## 3. Application Frame Conventions

1. **Sidebar (`240px` desktop, drawer on `< lg`):**
   - Dark navy linear gradient (`--gms-sidebar-from` `#0b172a` to `--gms-sidebar-to` `#0f1d36`).
   - Top brand header with royal-blue rounded square barbell SVG and `GMS` wordmark (reusing existing inline SVG architecture; zero external image dependencies).
   - Scrollable grouped navigation built from a single navigation config module.
   - Active link highlighted with solid `--gms-nav-active` (`#2563eb`) rounded background and crisp white text; inactive items use `--gms-nav-inactive` (`#cbd5e1`).
   - Notifications nav item displays an unread badge (`--gms-badge-notification` `#ef4444`) driven by `GET /notifications/unread-count`.
   - Bottom promotional / gym card rendered inside `--gms-sidebar-card` with a subtle CSS/SVG fitness graphic (no external assets).
2. **Top Header (`64px` high):**
   - Surface background (`--gms-bg-header`) with subtle bottom border (`--gms-border`).
   - Left: mobile drawer menu button (`< lg`) + global search input (`min-h-[40px]`, links/filters by query without calling unverified global-search backend endpoints).
   - Right: Light/Dark theme toggle button, notification bell button with unread indicator, and user profile menu showing initials avatar (generated from `user.fullName`, never an external image), user full name, role label, and Sign Out (`POST /api/auth/logout`).
3. **Accessibility & Copy Rules:**
   - All visible labels, headings, button captions, status labels, empty states, and errors live in `apps/web/src/messages/en.ts`.
   - Minimum touch target `44x44px` on interactive drawer/header controls; visible `:focus-visible` outline (`--gms-focus-ring`).
   - UI visibility always checks `user.permissions` codes via `hasPermission(...)` / `<PermissionGate>`, never `role.code` checks (except noting backend-enforced member self-service routes).

---

## 4. Navigation Groups & Permission Mapping

All navigation items come from a **single configuration array**. Every permission code below is verified in [API_NOTES.md](./API_NOTES.md) Section 6 & Section 7.

| Group | Nav Item | Route | Required Permission(s) (`anyOf`) | Verified Backend Source (`API_NOTES.md`) |
|---|---|---|---|---|
| **Overview** | Dashboard | `/` | Signed-in user (member uses self-service summary; staff uses `members.read`, `attendance.view`, `finance.view`, or `progress.read`) | `GET /dashboard/summary`, `GET /trainer/dashboard`, `/checkin/status` |
| **Overview** | Notifications | `/notifications` | Signed-in user (`requireAuth`) | `GET /notifications`, `GET /notifications/unread-count` |
| **Front Desk** | Members | `/members` | `members.read` | `GET /members` |
| **Front Desk** | Plans & Offers | `/plans` | `plans.manage` or `memberships.manage` | `GET /plans`, `GET /plans/offers` |
| **Front Desk** | Memberships | `/memberships` | `memberships.manage` or `members.read` | `GET /memberships`, `GET /memberships/expiring` |
| **Front Desk** | Attendance | `/attendance` | `attendance.view` or `attendance.manual` | `GET /attendance`, `GET /attendance/today`, `GET /attendance/attempts` |
| **Front Desk** | Gym QR Code | `/qr` | `qr.manage` | `GET /qr`, `POST /attendance/qr-token/rotate` |
| **Finance** | Payments & Refunds | `/payments` | `payments.record`, `payments.verify`, `payments.void`, `payments.refund`, or `finance.view` | `GET /payments`, `GET /refunds` |
| **Finance** | Expenses | `/expenses` | `expenses.manage` | `GET /expenses` |
| **Finance** | Finance Overview | `/finance` | `finance.view` | `GET /finance/summary`, `GET /finance/monthly`, `GET /finance/outstanding` |
| **Finance** | Reports & Exports | `/reports` | `reports.view` or `reports.export` | `GET /reports/:report` |
| **Coaching** | Trainers | `/trainers` | `trainers.manage` or `members.read` | `GET /trainers`, `GET /trainers/assignments` |
| **Coaching** | Exercise Library | `/exercises` | `exercises.manage` or `workout_plans.manage` | `GET /exercises`, `GET /muscle-groups`, `GET /equipment-types` |
| **Coaching** | Workout Plans | `/workout-plans` | `workout_plans.manage` | `GET /workout-plans` |
| **Coaching** | Workout Assignments | `/assignments` | `workout_plans.assign` | `GET /assignments` |
| **Member Portal** | My Membership & QR | `/portal` | User with `member !== null` (`member` self-service) | `GET /memberships/me`, `GET /checkin/status`, `POST /attendance/qr-checkin`, `GET /payments/me` |
| **Member Portal** | My Workouts & Progress | `/portal/workouts` | User with `member !== null` (`member` self-service) | `GET /me/workout/plan`, `GET /me/workout/today`, `GET /me/workout-sessions`, `GET /me/progress/*` |
| **Administration** | Member Import | `/imports` | `members.import` | `GET /imports`, `POST /imports`, `GET /imports/template` |
| **Administration** | Staff & Roles | `/staff` | `staff.manage` | `GET /staff`, `GET /users`, `GET /roles`, `GET /permissions` |
| **Administration** | Gym Settings | `/settings` | `settings.manage` | `GET /settings`, `PATCH /settings` |
| **Administration** | Audit Log | `/audit-logs` | `audit.view` | `GET /audit-logs` |

### Important Permission & Scope Notes (`API_NOTES.md`)
- **`equipment.manage` omitted from navigation:** Although seeded for `owner`/`admin`, `apps/api` currently has **zero equipment API routes**, so no equipment screen or endpoint is added.
- **Role Editing Guard:** Updating permissions (`PUT /roles/:id/permissions`) is restricted to `owner` on the backend (`requireRole(["owner"])`).
- **Trainer Scoping:** Users with `members.read` / `attendance.view` / `progress.read` who are trainers are automatically scoped by the backend to currently assigned members.
- **No Unapproved Endpoints:** Member-only routes (`/me/workout/*`, `/me/progress/*`, `/checkin/status`) are shown when the signed-in profile includes `user.member` (never granting staff permissions by role name).

---

## 5. Shared UI Component Contracts

All business screens and placeholder pages compose these standardized primitives under `apps/web/src/components/ui/`:

1. **`PageHeader`**: Title, optional subtitle/breadcrumb, optional right-hand action slot, consistent bottom margin.
2. **`PermissionGate`**: Accepts `requires` (`string | string[]`) + `mode` (`"any" | "all"`), renders children only when the signed-in user holds matching permission codes (with optional `fallback`), always remembering the server enforces 403.
3. **`MoneyText`**: Formats backend decimal strings (e.g. `"1500.00"` or `"1500"`) with `ETB` currency display using string/integer-minor-unit formatting rules (never float arithmetic) and `tabular-nums`.
4. **`DateText`**: Formats ISO-8601 UTC strings and `YYYY-MM-DD` date strings consistently for display (respecting local or explicit `Africa/Addis_Ababa` presentation).
5. **`StatusBadge`**: Standardized semantic pill (`positive`, `warning`, `danger`, `info`, `neutral`) covering backend statuses (`active`, `verified`, `pending`, `frozen`, `upcoming`, `expired`, `voided`, `cancelled`, `disabled`, `inactive`).
6. **`DataTable`**: Typed columns, sortable headers, loading skeleton rows, empty state fallback, error state retry hook, and pagination footer matching backend `{ page, limit, total, totalPages }`.
7. **`ConfirmDialog`**: Accessible modal dialog (`role="dialog"`, `aria-modal="true"`, Escape & backdrop handling) with normal and destructive confirm variants and pending/disabled submit state.
8. **`FileUpload`**: Drag-and-drop / file picker validated to `<= 5MB` (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`, or `.xlsx`/`.csv` when configured) wired to `/api/proxy/files` (`multipart/form-data`).
9. **`EmptyState` & `ErrorState`**: Uniform centered or inline callout states with icon, localized title/description from `en.ts`, and optional primary/retry action.
10. **Component Preview Route (`/dev/components`)**: Internal showcase rendering normal, loading, empty, and error states for every shared building block in both light and dark modes.
