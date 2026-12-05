import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { voidExpenseSchema } from "@/validators/finance";
import { voidExpense } from "@/services/finance.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "expenses.manage");
    const { id } = await context.params;
    const expenseId = parseBigIntId(id, "expense ID");
    const body = await parseJsonBody(request, voidExpenseSchema);
    const meta = getClientMetadata(request);
    const expense = await voidExpense(expenseId, body, auth, meta);
    return ok(expense, "Expense voided");
  }
);
