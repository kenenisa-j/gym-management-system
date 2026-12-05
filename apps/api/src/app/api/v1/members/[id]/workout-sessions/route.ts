import { NextRequest } from "next/server";
import { parseQuery } from "@/lib/http/request";
import { paginated, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { listMemberSessionsQuerySchema } from "@/validators/workout-sessions";
import { listMemberWorkoutSessions } from "@/services/workout-sessions.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "progress.read");
    const { id } = await context.params;
    const memberId = parseBigIntId(id, "member ID");
    const query = parseQuery(request, listMemberSessionsQuerySchema);
    const result = await listMemberWorkoutSessions(memberId, query, auth);
    return paginated(
      result.items,
      result.page,
      result.limit,
      result.total,
      "Member workout sessions retrieved"
    );
  }
);
