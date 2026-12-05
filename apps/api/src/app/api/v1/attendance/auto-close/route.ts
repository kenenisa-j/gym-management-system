import { NextRequest } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { autoCloseOpenVisits } from "@/services/attendance.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "attendance.manual");
  const meta = getClientMetadata(request);
  const result = await autoCloseOpenVisits(auth, meta);
  return ok(result, "Open visits auto-closed");
});
