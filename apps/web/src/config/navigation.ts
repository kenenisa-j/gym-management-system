import type { AuthUser } from "@/lib/api/types";
import { hasAnyPermissionCode } from "@/lib/auth/permissions";
import { en } from "@/messages/en";

export type NavGroupId =
  | "overview"
  | "frontDesk"
  | "finance"
  | "coaching"
  | "memberPortal"
  | "administration";

export type NavItemId = keyof typeof en.nav.items;

export type NavIconName =
  | "dashboard"
  | "bell"
  | "users"
  | "tag"
  | "card"
  | "calendarCheck"
  | "qrCode"
  | "creditCard"
  | "receipt"
  | "wallet"
  | "barChart"
  | "userCheck"
  | "dumbbell"
  | "clipboardList"
  | "target"
  | "idCard"
  | "activity"
  | "upload"
  | "shield"
  | "settings"
  | "history";

export interface NavItemConfig {
  id: NavItemId;
  href: string;
  group: NavGroupId;
  icon: NavIconName;
  label: string;
  description: string;
  anyOfPermissions?: readonly string[];
  requiresMemberProfile?: boolean;
  showUnreadBadge?: boolean;
}

export interface VisibleNavGroup {
  id: NavGroupId;
  label: string;
  items: NavItemConfig[];
}

export const NAV_GROUP_ORDER: readonly NavGroupId[] = [
  "overview",
  "frontDesk",
  "finance",
  "coaching",
  "memberPortal",
  "administration",
] as const;

/**
 * Single source of truth for all authenticated GMS web navigation routes.
 * Permission codes and member profile rules match `docs/web/API_NOTES.md` and `docs/web/DESIGN.md`.
 */
export const NAVIGATION_ITEMS: readonly NavItemConfig[] = [
  {
    id: "dashboard",
    href: "/",
    group: "overview",
    icon: "dashboard",
    label: en.nav.items.dashboard.label,
    description: en.nav.items.dashboard.description,
  },
  {
    id: "notifications",
    href: "/notifications",
    group: "overview",
    icon: "bell",
    label: en.nav.items.notifications.label,
    description: en.nav.items.notifications.description,
    showUnreadBadge: true,
  },
  {
    id: "members",
    href: "/members",
    group: "frontDesk",
    icon: "users",
    label: en.nav.items.members.label,
    description: en.nav.items.members.description,
    anyOfPermissions: ["members.read"],
  },
  {
    id: "plans",
    href: "/plans",
    group: "frontDesk",
    icon: "tag",
    label: en.nav.items.plans.label,
    description: en.nav.items.plans.description,
    anyOfPermissions: ["plans.manage", "memberships.manage"],
  },
  {
    id: "memberships",
    href: "/memberships",
    group: "frontDesk",
    icon: "card",
    label: en.nav.items.memberships.label,
    description: en.nav.items.memberships.description,
    anyOfPermissions: ["memberships.manage", "members.read"],
  },
  {
    id: "attendance",
    href: "/attendance",
    group: "frontDesk",
    icon: "calendarCheck",
    label: en.nav.items.attendance.label,
    description: en.nav.items.attendance.description,
    anyOfPermissions: ["attendance.view", "attendance.manual"],
  },
  {
    id: "qr",
    href: "/qr",
    group: "frontDesk",
    icon: "qrCode",
    label: en.nav.items.qr.label,
    description: en.nav.items.qr.description,
    anyOfPermissions: ["qr.manage"],
  },
  {
    id: "payments",
    href: "/payments",
    group: "finance",
    icon: "creditCard",
    label: en.nav.items.payments.label,
    description: en.nav.items.payments.description,
    anyOfPermissions: [
      "payments.record",
      "payments.verify",
      "payments.void",
      "payments.refund",
      "finance.view",
    ],
  },
  {
    id: "expenses",
    href: "/expenses",
    group: "finance",
    icon: "receipt",
    label: en.nav.items.expenses.label,
    description: en.nav.items.expenses.description,
    anyOfPermissions: ["expenses.manage"],
  },
  {
    id: "finance",
    href: "/finance",
    group: "finance",
    icon: "wallet",
    label: en.nav.items.finance.label,
    description: en.nav.items.finance.description,
    anyOfPermissions: ["finance.view"],
  },
  {
    id: "reports",
    href: "/reports",
    group: "finance",
    icon: "barChart",
    label: en.nav.items.reports.label,
    description: en.nav.items.reports.description,
    anyOfPermissions: ["reports.view", "reports.export"],
  },
  {
    id: "trainers",
    href: "/trainers",
    group: "coaching",
    icon: "userCheck",
    label: en.nav.items.trainers.label,
    description: en.nav.items.trainers.description,
    anyOfPermissions: ["trainers.manage", "members.read"],
  },
  {
    id: "exercises",
    href: "/exercises",
    group: "coaching",
    icon: "dumbbell",
    label: en.nav.items.exercises.label,
    description: en.nav.items.exercises.description,
    anyOfPermissions: ["exercises.manage", "workout_plans.manage"],
  },
  {
    id: "workoutPlans",
    href: "/workout-plans",
    group: "coaching",
    icon: "clipboardList",
    label: en.nav.items.workoutPlans.label,
    description: en.nav.items.workoutPlans.description,
    anyOfPermissions: ["workout_plans.manage"],
  },
  {
    id: "assignments",
    href: "/assignments",
    group: "coaching",
    icon: "target",
    label: en.nav.items.assignments.label,
    description: en.nav.items.assignments.description,
    anyOfPermissions: ["workout_plans.assign"],
  },
  {
    id: "portal",
    href: "/portal",
    group: "memberPortal",
    icon: "idCard",
    label: en.nav.items.portal.label,
    description: en.nav.items.portal.description,
    requiresMemberProfile: true,
  },
  {
    id: "portalWorkouts",
    href: "/portal/workouts",
    group: "memberPortal",
    icon: "activity",
    label: en.nav.items.portalWorkouts.label,
    description: en.nav.items.portalWorkouts.description,
    requiresMemberProfile: true,
  },
  {
    id: "imports",
    href: "/imports",
    group: "administration",
    icon: "upload",
    label: en.nav.items.imports.label,
    description: en.nav.items.imports.description,
    anyOfPermissions: ["members.import"],
  },
  {
    id: "staff",
    href: "/staff",
    group: "administration",
    icon: "shield",
    label: en.nav.items.staff.label,
    description: en.nav.items.staff.description,
    anyOfPermissions: ["staff.manage"],
  },
  {
    id: "settings",
    href: "/settings",
    group: "administration",
    icon: "settings",
    label: en.nav.items.settings.label,
    description: en.nav.items.settings.description,
    anyOfPermissions: ["settings.manage"],
  },
  {
    id: "auditLogs",
    href: "/audit-logs",
    group: "administration",
    icon: "history",
    label: en.nav.items.auditLogs.label,
    description: en.nav.items.auditLogs.description,
    anyOfPermissions: ["audit.view"],
  },
] as const;

export type NavAccessSubject = Pick<AuthUser, "permissions" | "member">;

/**
 * Evaluates whether a signed-in user may see/access a navigation item
 * using permission codes (and member profile existence for self-service routes).
 */
export function canAccessNavItem(
  item: NavItemConfig,
  user: NavAccessSubject,
): boolean {
  if (item.requiresMemberProfile && user.member === null) {
    return false;
  }

  if (!item.anyOfPermissions || item.anyOfPermissions.length === 0) {
    return true;
  }

  return hasAnyPermissionCode(
    { permissions: user.permissions },
    item.anyOfPermissions,
  );
}

/**
 * Returns navigation groups filtered for the authenticated user, omitting empty groups.
 */
export function getVisibleNavigationGroups(
  user: NavAccessSubject,
): VisibleNavGroup[] {
  const visibleItems = NAVIGATION_ITEMS.filter((item) =>
    canAccessNavItem(item, user),
  );

  const groups: VisibleNavGroup[] = [];
  for (const groupId of NAV_GROUP_ORDER) {
    const items = visibleItems.filter((item) => item.group === groupId);
    if (items.length > 0) {
      groups.push({
        id: groupId,
        label: en.shell.navGroups[groupId],
        items,
      });
    }
  }

  return groups;
}

/**
 * Flattens all navigation items permitted for the current user (used by top-bar quick search).
 */
export function getVisibleNavigationItems(
  user: NavAccessSubject,
): NavItemConfig[] {
  return NAVIGATION_ITEMS.filter((item) => canAccessNavItem(item, user));
}

/**
 * Determines whether a navigation link should display as active for the current pathname.
 */
export function isNavItemActive(href: string, pathname: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  if (href === "/portal") {
    return (
      pathname === "/portal" ||
      (pathname.startsWith("/portal/") && !pathname.startsWith("/portal/workouts"))
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Looks up a navigation item definition by its stable ID.
 */
export function getNavItemById(id: NavItemId): NavItemConfig {
  const found = NAVIGATION_ITEMS.find((item) => item.id === id);
  if (!found) {
    throw new Error(`Unknown navigation item: ${id}`);
  }
  return found;
}
