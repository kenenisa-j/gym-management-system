import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { created, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { qrScanSchema } from "@/validators/attendance";
import { qrCheckIn } from "@/services/attendance.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const body = await parseJsonBody(request, qrScanSchema);
  const meta = getClientMetadata(request);
  const attendance = await qrCheckIn(body, auth, meta);
  return created({ attendance }, "Checked in successfully");
});
