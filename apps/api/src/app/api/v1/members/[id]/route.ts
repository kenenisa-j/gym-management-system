import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth, requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { updateMemberSchema } from "@/validators/members";
import { getMemberById, updateMember } from "@/services/members.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const memberId = parseBigIntId(id, "member ID");
    const member = await getMemberById(memberId, auth);
    return ok({ member }, "Member retrieved");
  }
);

export const PATCH = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "members.write");
    const { id } = await context.params;
    const memberId = parseBigIntId(id, "member ID");
    const body = await parseJsonBody(request, updateMemberSchema);
    const meta = getClientMetadata(request);
    const member = await updateMember(memberId, body, auth, meta);
    return ok({ member }, "Member updated");
  }
);
