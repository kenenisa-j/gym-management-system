import Link from "next/link";
import { MembershipDetailClient } from "@/components/memberships/MembershipDetailClient";
import { requireAuthSession } from "@/lib/auth/session";
import { en } from "@/messages/en";

export default async function MembershipDetailPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    const session = await requireAuthSession("/login");

    if (!/^\d+$/.test(id)) {
        return (
            <section className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-6">
                <h1 className="text-xl font-semibold">
                    {en.memberships.detail.invalidIdTitle}
                </h1>
                <p className="mt-2 text-sm text-[var(--gms-text-secondary)]">
                    {en.memberships.detail.invalidIdDescription}
                </p>
                <Link
                    href="/memberships"
                    className="mt-4 inline-flex min-h-[40px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white"
                >
                    {en.memberships.detail.backToList}
                </Link>
            </section>
        );
    }

    return (
        <MembershipDetailClient
            membershipId={id}
            canManageMemberships={session.permissions.includes("memberships.manage")}
            canManagePlans={session.permissions.includes("plans.manage")}
        />
    );
}