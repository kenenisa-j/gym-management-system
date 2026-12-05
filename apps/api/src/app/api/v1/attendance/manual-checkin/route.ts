import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { created, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { manualCheckInSchema } from "@/validators/attendance";
import { manualCheckIn } from "@/services/attendance.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "attendance.manual");
  const body = await parseJsonBody(request, manualCheckInSchema);
  const meta = getClientMetadata(request);
  const attendance = await manualCheckIn(body, auth, meta);
  return created({ attendance }, "Member checked in manually");
});
