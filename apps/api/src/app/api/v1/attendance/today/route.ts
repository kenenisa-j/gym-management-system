import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { getTodayAttendance } from "@/services/attendance.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "attendance.view");
  const checkins = await getTodayAttendance(auth);
  return ok({ checkins }, "Today's attendance retrieved");
});
