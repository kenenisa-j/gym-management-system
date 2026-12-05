import { NextRequest } from "next/server";
import { parseQuery } from "@/lib/http/request";
import { paginated, withErrorHandling } from "@/lib/http/response";
import { requireRole } from "@/lib/auth/guards";
import { listMySessionsQuerySchema } from "@/validators/workout-sessions";
import { listMyWorkoutSessions } from "@/services/workout-sessions.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireRole(request, ["member"]);
  const query = parseQuery(request, listMySessionsQuerySchema);
  const result = await listMyWorkoutSessions(query, auth);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "My workout sessions retrieved"
  );
});
