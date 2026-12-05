import { NextRequest } from "next/server";
import { parseQuery } from "@/lib/http/request";
import { paginated, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { listCheckinAttemptsQuerySchema } from "@/validators/attendance";
import { listCheckinAttempts } from "@/services/attendance.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requirePermission(request, "attendance.view");
  const query = parseQuery(request, listCheckinAttemptsQuerySchema);
  const result = await listCheckinAttempts(query);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Check-in attempts retrieved"
  );
});
