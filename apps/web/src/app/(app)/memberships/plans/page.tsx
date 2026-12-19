import Link from "next/link";
import { PlansClient } from "@/components/memberships/PlansClient";
import { requireAuthSession } from "@/lib/auth/session";
import { en } from "@/messages/en";

export default async function MembershipPlansPage() {
    const session = await requireAuthSession("/login");
    const canManagePlans = session.permissions.includes("plans.manage");

    if (!canManagePlans) {
        return (
            <section className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-6 sm:p-8">
                <h1 className="text-xl font-semibold text-[var(--gms-text-primary)]">
                    {en.shell.placeholder.restrictedTitle}
                </h1>
                <p className="mt-2 text-sm text-[var(--gms-text-secondary)]">
                    {en.shell.placeholder.restrictedDescription}
                </p>
                <Link
                    href="/memberships"
                    className="mt-5 inline-flex min-h-[40px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white"
                >
                    {en.memberships.detail.backToList}
                </Link>
            </section>
        );
    }

    return <PlansClient canManagePlans={canManagePlans} />;
}