import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAnyPermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { deactivateMemberSchema } from "@/validators/members";
import { deactivateMember } from "@/services/members.service";

export const POST = withErrorHandling(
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
    const body = await parseJsonBody(request, deactivateMemberSchema);
    const meta = getClientMetadata(request);
    const member = await deactivateMember(memberId, body, auth, meta);
    return ok({ member }, "Member deactivated");
  }
);
