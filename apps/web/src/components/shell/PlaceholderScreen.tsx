import Link from "next/link";
import {
  canAccessNavItem,
  getNavItemById,
  type NavItemId,
} from "@/config/navigation";
import { requireAuthSession } from "@/lib/auth/session";
import { en } from "@/messages/en";
import { NavIcon } from "./ShellIcons";

export async function PlaceholderScreen({
  navId,
}: {
  navId: NavItemId;
}) {
  const session = await requireAuthSession("/login");
  const navItem = getNavItemById(navId);
  const allowed = canAccessNavItem(navItem, {
    permissions: session.permissions,
    member: session.user.member,
  });

  if (!allowed) {
    return (
      <section
        style={{ boxShadow: "var(--gms-shadow-card)" }}
        className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-6 sm:p-8"
      >
        <h1 className="text-xl font-semibold text-[var(--gms-text-primary)]">
          {en.shell.placeholder.restrictedTitle}
        </h1>
        <p className="mt-2 text-sm text-[var(--gms-text-secondary)]">
          {en.shell.placeholder.restrictedDescription}
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex min-h-[40px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--gms-brand-primary-hover)]"
        >
          {en.shell.placeholder.backToDashboard}
        </Link>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <section
        style={{ boxShadow: "var(--gms-shadow-card)" }}
        className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-6 sm:p-8"
      >
        <div className="flex flex-wrap items-start gap-4">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--gms-brand-primary-soft)] text-[var(--gms-brand-primary)]">
            <NavIcon name={navItem.icon} className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center rounded-full bg-[var(--gms-status-info-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--gms-status-info-text)]">
              {en.shell.placeholder.badge}
            </span>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--gms-text-primary)]">
              {navId === "dashboard"
                ? en.shell.placeholder.dashboardTitle
                : navItem.label}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--gms-text-secondary)]">
              {navId === "dashboard"
                ? en.shell.placeholder.dashboardSubtitle
                : navItem.description}
            </p>
          </div>
        </div>

        <dl className="mt-6 grid grid-cols-1 gap-4 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] p-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-[var(--gms-text-secondary)]">
              {en.shell.placeholder.routeLabel}
            </dt>
            <dd className="mt-1 font-mono text-sm text-[var(--gms-text-primary)]">
              {navItem.href}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[var(--gms-text-secondary)]">
              {en.shell.placeholder.permissionsRequired}
            </dt>
            <dd className="mt-1 text-sm text-[var(--gms-text-primary)]">
              {navItem.requiresMemberProfile
                ? en.shell.placeholder.memberProfileRequired
                : navItem.anyOfPermissions && navItem.anyOfPermissions.length > 0
                  ? navItem.anyOfPermissions.join(", ")
                  : en.shell.placeholder.openAccess}
            </dd>
          </div>
        </dl>
      </section>

      {navId === "dashboard" ? (
        <section
          style={{ boxShadow: "var(--gms-shadow-card)" }}
          className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-6"
        >
          <h2 className="text-base font-semibold text-[var(--gms-text-primary)]">
            {en.shell.placeholder.sessionDetailsHeading}
          </h2>

          <dl className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] p-4 sm:grid-cols-3">
            <div>
              <dt className="text-xs font-medium text-[var(--gms-text-secondary)]">
                {en.shell.placeholder.userLabel}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-[var(--gms-text-primary)]">
                {session.user.fullName}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[var(--gms-text-secondary)]">
                {en.shell.placeholder.contactLabel}
              </dt>
              <dd className="mt-1 text-sm text-[var(--gms-text-primary)]">
                {session.user.email ?? session.user.phone}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[var(--gms-text-secondary)]">
                {en.shell.placeholder.roleLabel}
              </dt>
              <dd className="mt-1 text-sm font-medium text-[var(--gms-text-primary)]">
                {session.user.role.name}
              </dd>
            </div>
          </dl>

          <div className="mt-5">
            <p className="text-xs font-medium text-[var(--gms-text-secondary)]">
              {en.shell.placeholder.permissionsHeading} ({session.permissions.length})
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {session.permissions.map((permission) => (
                <span
                  key={permission}
                  className="rounded-md border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-2 py-0.5 font-mono text-[11px] text-[var(--gms-text-secondary)]"
                >
                  {permission}
                </span>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
