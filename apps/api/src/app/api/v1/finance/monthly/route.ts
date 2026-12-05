import { NextRequest } from "next/server";
import { parseQuery } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { financeMonthlyQuerySchema } from "@/validators/finance";
import { getFinanceMonthly } from "@/services/finance.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requirePermission(request, "finance.view");
  const query = parseQuery(request, financeMonthlyQuerySchema);
  const months = await getFinanceMonthly(query);
  return ok(months, "Monthly finance retrieved");
});
