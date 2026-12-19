import Link from "next/link";
import { MemberRegistrationWizard } from "@/components/members/MemberRegistrationWizard";
import { requireAuthSession } from "@/lib/auth/session";
import { en } from "@/messages/en";

export default async function NewMemberPage() {
    const session = await requireAuthSession("/login");
    const canWrite = session.permissions.includes("members.write");

    if (!canWrite) {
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
                    href="/members"
                    className="mt-5 inline-flex min-h-[40px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--gms-brand-primary-hover)]"
                >
                    {en.members.register.backToMembers}
                </Link>
            </section>
        );
    }

    return (
        <MemberRegistrationWizard
            canManageMemberships={session.permissions.includes("memberships.manage")}
            canManageTrainers={session.permissions.includes("trainers.manage")}
            canRecordPayments={session.permissions.includes("payments.record")}
            canVerifyPayments={session.permissions.includes("payments.verify")}
        />
    );
}