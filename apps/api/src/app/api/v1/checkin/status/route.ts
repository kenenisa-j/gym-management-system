import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { getCheckinStatus } from "@/services/attendance.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const status = await getCheckinStatus(auth);
  return ok(status, "Check-in status retrieved");
});
