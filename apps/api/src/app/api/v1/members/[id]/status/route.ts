import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAnyPermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { updateMemberStatusSchema } from "@/validators/members";
import { updateMemberStatus } from "@/services/members.service";

export const PATCH = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAnyPermission(request, [
      "members.write",
      "memberships.manage",
    ]);
    const { id } = await context.params;
    const memberId = parseBigIntId(id, "member ID");
    const body = await parseJsonBody(request, updateMemberStatusSchema);
    const meta = getClientMetadata(request);
    const member = await updateMemberStatus(memberId, body, auth, meta);
    return ok({ member }, "Member status updated");
  }
);
