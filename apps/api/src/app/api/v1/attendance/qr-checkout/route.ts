import { NextRequest } from "next/server";
import { parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { qrScanSchema } from "@/validators/attendance";
import { qrCheckOut } from "@/services/attendance.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const body = await parseJsonBody(request, qrScanSchema);
  const attendance = await qrCheckOut(body, auth);
  return ok({ attendance }, "Checked out successfully");
});
