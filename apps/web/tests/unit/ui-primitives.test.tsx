import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DateText } from "@/components/ui/DateText";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { MoneyText } from "@/components/ui/MoneyText";
import { PageHeader } from "@/components/ui/PageHeader";
import { PermissionGate } from "@/components/ui/PermissionGate";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDateInGymTimeZone } from "@/lib/format/date";
import { formatMoney } from "@/lib/format/money";
import { en } from "@/messages/en";

describe("formatMoney and MoneyText", () => {
  it("formats backend decimal money strings as ETB without float arithmetic", () => {
    expect(formatMoney("1500.00")).toBe("1,500.00 ETB");
    expect(formatMoney("1500")).toBe("1,500.00 ETB");
    expect(formatMoney("9999999999.99")).toBe("9,999,999,999.99 ETB");
    expect(formatMoney("-250.5")).toBe("-250.50 ETB");
    expect(formatMoney("42.126")).toBe("42.13 ETB");
    expect(formatMoney("1200.00", { showCurrency: false })).toBe("1,200.00");
    expect(formatMoney(null)).toBe(en.ui.common.emptyValue);
    expect(formatMoney("invalid")).toBe(en.ui.common.emptyValue);

    const html = renderToStaticMarkup(<MoneyText amount="2500.50" />);
    expect(html).toContain("2,500.50 ETB");
    expect(html).toContain("tabular-nums");
  });
});

describe("formatDateInGymTimeZone and DateText", () => {
  it("formats UTC ISO timestamps in Africa/Addis_Ababa (UTC+3)", () => {
    // 2026-12-18 22:30:00 UTC is 2026-12-19 01:30 AM in Addis Ababa
    const formatted = formatDateInGymTimeZone("2026-12-18T22:30:00.000Z", {
      mode: "datetime",
    });
    expect(formatted).toContain("Dec 19, 2026");

    // Date-only YYYY-MM-DD stays on Dec 18, 2026 without shifting day
    expect(formatDateInGymTimeZone("2026-12-18")).toBe("Dec 18, 2026");
    expect(formatDateInGymTimeZone(null)).toBe(en.ui.common.emptyValue);

    const html = renderToStaticMarkup(
      <DateText value="2026-12-18T22:30:00.000Z" mode="date" />,
    );
    expect(html).toContain("<time");
    expect(html).toContain("Dec 19, 2026");
  });
});

describe("Group 1 UI primitives", () => {
  it("renders PageHeader with breadcrumbs, title, subtitle, and actions", () => {
    const html = renderToStaticMarkup(
      <PageHeader
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Members" }]}
        title="Members"
        subtitle="Directory of gym members"
        actions={<button type="button">Add member</button>}
      />,
    );

    expect(html).toContain("Overview");
    expect(html).toContain("Members");
    expect(html).toContain("Directory of gym members");
    expect(html).toContain("Add member");
  });

  it("gates UI with PermissionGate in any and all modes", () => {
    const allowedAny = renderToStaticMarkup(
      <PermissionGate
        permissions={["members.read"]}
        requires={["members.read", "members.write"]}
        mode="any"
      >
        <span>Allowed Action</span>
      </PermissionGate>,
    );
    expect(allowedAny).toContain("Allowed Action");

    const blockedAll = renderToStaticMarkup(
      <PermissionGate
        permissions={["members.read"]}
        requires={["members.read", "members.write"]}
        mode="all"
        fallback={<span>Hidden Fallback</span>}
      >
        <span>Allowed Action</span>
      </PermissionGate>,
    );
    expect(blockedAll).not.toContain("Allowed Action");
    expect(blockedAll).toContain("Hidden Fallback");
  });

  it("renders StatusBadge for member, membership, payment, and attendance statuses", () => {
    const statuses = [
      "active",
      "suspended",
      "frozen",
      "upcoming",
      "expired",
      "verified",
      "pending",
      "voided",
      "checked_in",
      "overridden",
      "rejected",
    ] as const;

    for (const status of statuses) {
      const html = renderToStaticMarkup(<StatusBadge status={status} />);
      expect(html).toContain(en.ui.statuses[status]);
    }
  });

  it("renders EmptyState and ErrorState with accessible markup", () => {
    const emptyHtml = renderToStaticMarkup(
      <EmptyState title="No members yet" description="Create your first member." />,
    );
    expect(emptyHtml).toContain("No members yet");
    expect(emptyHtml).toContain("Create your first member.");

    const errorHtml = renderToStaticMarkup(
      <ErrorState message="Request timed out" onRetry={() => {}} />,
    );
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain("Request timed out");
    expect(errorHtml).toContain(en.ui.common.retry);
  });
});
