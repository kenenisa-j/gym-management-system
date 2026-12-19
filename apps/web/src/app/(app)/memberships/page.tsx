import Link from "next/link";
import { MembershipsListClient } from "@/components/memberships/MembershipsListClient";
import { requireAuthSession } from "@/lib/auth/session";
import { en } from "@/messages/en";

export default async function MembershipsPage() {
  const session = await requireAuthSession("/login");
  const canView =
    session.permissions.includes("memberships.manage") ||
    session.permissions.includes("members.read");

  if (!canView) {
    return (
      <section className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-6 sm:p-8">
        <h1 className="text-xl font-semibold text-[var(--gms-text-primary)]">
          {en.shell.placeholder.restrictedTitle}
        </h1>
        <p className="mt-2 text-sm text-[var(--gms-text-secondary)]">
          {en.shell.placeholder.restrictedDescription}
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex min-h-[40px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white"
        >
          {en.shell.placeholder.backToDashboard}
        </Link>
      </section>
    );
  }

  return (
    <MembershipsListClient
      canManageMemberships={session.permissions.includes("memberships.manage")}
      canManagePlans={session.permissions.includes("plans.manage")}
    />
  );
}