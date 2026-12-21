import { OutstandingBalancesClient } from "@/components/finance/OutstandingBalancesClient";
import { hasPermissionCode } from "@/lib/auth/permissions";
import { requireAuthSession } from "@/lib/auth/session";

export default async function FinanceOutstandingPage() {
    const session = await requireAuthSession();
    const canViewFinance = hasPermissionCode(session.user, "finance.view");
    const canManageExpenses = hasPermissionCode(session.user, "expenses.manage");

    return (
        <OutstandingBalancesClient
            canViewFinance={canViewFinance}
            canManageExpenses={canManageExpenses}
        />
    );
}