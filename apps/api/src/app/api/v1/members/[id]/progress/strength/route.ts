import { NextRequest } from "next/server";
import { parseQuery } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { strengthProgressQuerySchema } from "@/validators/progress";
import { getMemberStrengthProgress } from "@/services/progress.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "progress.read");
    const { id } = await context.params;
    const memberId = parseBigIntId(id, "member ID");
    const query = parseQuery(request, strengthProgressQuerySchema);
    const points = await getMemberStrengthProgress(memberId, query, auth);
    return ok({ points }, "Member strength progress retrieved");
  }
);
