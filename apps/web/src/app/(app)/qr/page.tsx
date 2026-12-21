import Link from "next/link";
import { QrManageClient } from "@/components/attendance/QrManageClient";
import { requireAuthSession } from "@/lib/auth/session";
import { en } from "@/messages/en";

export default async function QrPage() {
  const session = await requireAuthSession("/login");
  if (!session.permissions.includes("qr.manage")) {
    return (
      <section className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-6">
        <h1 className="text-xl font-semibold">
          {en.shell.placeholder.restrictedTitle}
        </h1>
        <p className="mt-2 text-sm text-[var(--gms-text-secondary)]">
          {en.shell.placeholder.restrictedDescription}
        </p>
        <Link
          href="/"
          className="mt-4 inline-flex min-h-[40px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white"
        >
          {en.shell.placeholder.backToDashboard}
        </Link>
      </section>
    );
  }

  return <QrManageClient />;
}