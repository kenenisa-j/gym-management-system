import { NextRequest } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAnyPermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { activateMember } from "@/services/members.service";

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
    const meta = getClientMetadata(request);
    const member = await activateMember(memberId, auth, meta);
    return ok({ member }, "Member activated");
  }
);
