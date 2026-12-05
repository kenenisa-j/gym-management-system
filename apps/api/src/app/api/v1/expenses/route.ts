import { NextRequest } from "next/server";
import {
  getClientMetadata,
  parseJsonBody,
  parseQuery,
} from "@/lib/http/request";
import { created, paginated, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import {
  createExpenseSchema,
  listExpensesQuerySchema,
} from "@/validators/finance";
import { createExpense, listExpenses } from "@/services/finance.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requirePermission(request, "expenses.manage");
  const query = parseQuery(request, listExpensesQuerySchema);
  const result = await listExpenses(query);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Expenses retrieved"
  );
});

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "expenses.manage");
  const body = await parseJsonBody(request, createExpenseSchema);
  const meta = getClientMetadata(request);
  const expense = await createExpense(body, auth, meta);
  return created(expense, "Expense recorded");
});
