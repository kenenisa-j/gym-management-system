import { NextRequest } from "next/server";
import { parseQuery } from "@/lib/http/request";
import { paginated, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { listAttendanceQuerySchema } from "@/validators/attendance";
import { listOwnAttendance } from "@/services/attendance.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const query = parseQuery(request, listAttendanceQuerySchema);
  const result = await listOwnAttendance(query, auth);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "My attendance history retrieved"
  );
});
