import { NextRequest } from "next/server";
import { parseQuery } from "@/lib/http/request";
import { paginated, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { listAttendanceQuerySchema } from "@/validators/attendance";
import { listAttendance } from "@/services/attendance.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "attendance.view");
  const query = parseQuery(request, listAttendanceQuerySchema);
  const result = await listAttendance(query, auth);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Attendance records retrieved"
  );
});
