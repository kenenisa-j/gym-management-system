import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/shell/AppShell";
import { SidebarContent } from "@/components/shell/SidebarContent";
import { getUserInitials, TopBar } from "@/components/shell/TopBar";
import {
  getVisibleNavigationGroups,
  getVisibleNavigationItems,
  isNavItemActive,
  NAVIGATION_ITEMS,
} from "@/config/navigation";
import type { AuthUser } from "@/lib/api/types";
import { en } from "@/messages/en";

vi.mock("next/navigation", () => ({
  usePathname: () => "/members",
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
}));

const BASE_USER: AuthUser = {
  id: "10",
  fullName: "Abebe Bikila",
  phone: "+251911223344",
  email: "staff@gym.local",
  photoUrl: null,
  preferredLanguage: "en",
  status: "active",
  activatedAt: "2026-01-01T00:00:00.000Z",
  lastLoginAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
  role: { code: "receptionist", name: "Receptionist" },
  permissions: [],
  member: null,
};

describe("navigation permission filtering and active route detection", () => {
  it("filters navigation groups strictly by permission codes and hides empty groups", () => {
    const groups = getVisibleNavigationGroups({
      permissions: ["members.read"],
      member: null,
    });

    expect(groups.map((group) => group.id)).toEqual([
      "overview",
      "frontDesk",
      "coaching",
    ]);
    expect(groups.flatMap((g) => g.items).map((i) => i.id)).toEqual([
      "dashboard",
      "notifications",
      "members",
      "memberships",
      "trainers",
    ]);
  });

  it("shows member portal routes only when user has a member profile", () => {
    const groups = getVisibleNavigationGroups({
      permissions: [],
      member: { id: "5", membershipCode: "GMS-0005" },
    });

    expect(groups.map((group) => group.id)).toEqual([
      "overview",
      "memberPortal",
    ]);
    expect(groups[1].items.map((item) => item.href)).toEqual([
      "/portal",
      "/portal/workouts",
    ]);
  });

  it("omits unimplemented equipment routes even when equipment.manage is held", () => {
    const items = getVisibleNavigationItems({
      permissions: ["equipment.manage"],
      member: null,
    });

    expect(items.some((item) => item.href.includes("equipment"))).toBe(false);
    expect(NAVIGATION_ITEMS.some((item) => item.href.includes("equipment"))).toBe(
      false,
    );
  });

  it("detects active routes accurately including /portal vs /portal/workouts", () => {
    expect(isNavItemActive("/", "/")).toBe(true);
    expect(isNavItemActive("/", "/members")).toBe(false);
    expect(isNavItemActive("/members", "/members/42")).toBe(true);
    expect(isNavItemActive("/portal", "/portal")).toBe(true);
    expect(isNavItemActive("/portal", "/portal/workouts")).toBe(false);
    expect(isNavItemActive("/portal/workouts", "/portal/workouts")).toBe(true);
  });
});

describe("application shell components", () => {
  it("renders sidebar branding, active state, unread badge, and Stronger Together card", () => {
    const groups = getVisibleNavigationGroups({
      permissions: ["members.read", "finance.view"],
      member: null,
    });

    const html = renderToStaticMarkup(
      <SidebarContent groups={groups} unreadCount={7} />,
    );

    expect(html).toContain(en.shell.brand.shortName);
    expect(html).toContain(en.shell.promo.title);
    expect(html).toContain("7");
    expect(html).toContain('aria-current="page"');
    expect(html).not.toContain("<img");
  });

  it("computes initials fallback and renders TopBar controls without external images", () => {
    expect(getUserInitials("Abebe Bikila")).toBe("AB");
    expect(getUserInitials("GMS")).toBe("GM");
    expect(getUserInitials("")).toBe("U");

    const user: AuthUser = {
      ...BASE_USER,
      permissions: ["members.read"],
    };

    const html = renderToStaticMarkup(
      <TopBar
        user={user}
        visibleItems={getVisibleNavigationItems(user)}
        unreadCount={120}
        onOpenMobileMenu={() => {}}
      />,
    );

    expect(html).toContain("AB");
    expect(html).toContain("Abebe Bikila");
    expect(html).toContain("Receptionist");
    expect(html).toContain("99+");
    expect(html).toContain(en.shell.header.searchPlaceholder);
    expect(html).not.toContain("<img");
  });

  it("renders AppShell wrapper with children and permission-filtered sidebar", () => {
    const user: AuthUser = {
      ...BASE_USER,
      permissions: ["staff.manage", "settings.manage"],
    };

    const html = renderToStaticMarkup(
      <AppShell user={user} initialUnreadCount={2}>
        <div>Child Content Marker</div>
      </AppShell>,
    ).replaceAll("&amp;", "&");

    expect(html).toContain("Child Content Marker");
    expect(html).toContain(en.nav.items.staff.label);
    expect(html).toContain(en.nav.items.settings.label);
    expect(html).not.toContain(en.nav.items.finance.label);
  });
});
