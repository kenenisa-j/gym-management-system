import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { manualCheckOutSchema } from "@/validators/attendance";
import { manualCheckOut } from "@/services/attendance.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "attendance.manual");
  const body = await parseJsonBody(request, manualCheckOutSchema);
  const meta = getClientMetadata(request);
  const attendance = await manualCheckOut(body, auth, meta);
  return ok({ attendance }, "Member checked out manually");
});
