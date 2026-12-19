import Link from "next/link";
import { MembersDirectoryClient } from "@/components/members/MembersDirectoryClient";
import { requireAuthSession } from "@/lib/auth/session";
import { en } from "@/messages/en";

export default async function MembersPage() {
  const session = await requireAuthSession("/login");
  const canRead = session.permissions.includes("members.read");

  if (!canRead) {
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

  const canWrite = session.permissions.includes("members.write");

  return <MembersDirectoryClient canWrite={canWrite} />;
}