import { ExpensesClient } from "@/components/finance/ExpensesClient";
import { hasPermissionCode } from "@/lib/auth/permissions";
import { requireAuthSession } from "@/lib/auth/session";

export default async function ExpensesPage() {
  const session = await requireAuthSession();
  const canViewFinance = hasPermissionCode(session.user, "finance.view");
  const canManageExpenses = hasPermissionCode(session.user, "expenses.manage");

  return (
    <ExpensesClient
      canViewFinance={canViewFinance}
      canManageExpenses={canManageExpenses}
    />
  );
}