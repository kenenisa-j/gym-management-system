import Link from "next/link";
import { PaymentsClient } from "@/components/payments/PaymentsClient";
import { requireAuthSession } from "@/lib/auth/session";
import { en } from "@/messages/en";

export default async function PaymentsPage() {
  const session = await requireAuthSession("/login");
  const canView =
    session.permissions.includes("payments.record") ||
    session.permissions.includes("payments.verify") ||
    session.permissions.includes("payments.void") ||
    session.permissions.includes("payments.refund") ||
    session.permissions.includes("finance.view");

  if (!canView) {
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

  return (
    <PaymentsClient
      mode="payments"
      canRecord={session.permissions.includes("payments.record")}
      canVerify={session.permissions.includes("payments.verify")}
      canVoid={session.permissions.includes("payments.void")}
      canRefund={session.permissions.includes("payments.refund")}
    />
  );
}