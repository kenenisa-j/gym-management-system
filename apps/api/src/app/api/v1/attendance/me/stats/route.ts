import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { getOwnAttendanceStats } from "@/services/attendance.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const stats = await getOwnAttendanceStats(auth);
  return ok({ stats }, "My attendance stats retrieved");
});
