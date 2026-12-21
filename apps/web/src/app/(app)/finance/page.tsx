import { FinanceOverviewClient } from "@/components/finance/FinanceOverviewClient";
import { hasPermissionCode } from "@/lib/auth/permissions";
import { requireAuthSession } from "@/lib/auth/session";

export default async function FinancePage() {
  const session = await requireAuthSession();
  const canViewFinance = hasPermissionCode(session.user, "finance.view");
  const canManageExpenses = hasPermissionCode(session.user, "expenses.manage");

  return (
    <FinanceOverviewClient
      canViewFinance={canViewFinance}
      canManageExpenses={canManageExpenses}
    />
  );
}