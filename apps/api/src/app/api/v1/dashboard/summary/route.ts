import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAnyPermission } from "@/lib/auth/guards";
import { getDashboardSummary } from "@/services/reports.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAnyPermission(request, [
    "members.read",
    "attendance.view",
    "finance.view",
  ]);
  const summary = await getDashboardSummary(auth);
  return ok(summary, "Dashboard summary retrieved");
});
