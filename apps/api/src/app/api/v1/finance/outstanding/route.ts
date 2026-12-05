import { NextRequest } from "next/server";
import { parseQuery } from "@/lib/http/request";
import { paginated, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { listOutstandingQuerySchema } from "@/validators/finance";
import { listOutstandingBalances } from "@/services/finance.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requirePermission(request, "finance.view");
  const query = parseQuery(request, listOutstandingQuerySchema);
  const result = await listOutstandingBalances(query);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Outstanding balances retrieved"
  );
});
