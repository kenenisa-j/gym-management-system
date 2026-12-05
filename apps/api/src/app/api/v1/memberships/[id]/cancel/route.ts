import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { cancelMembershipSchema } from "@/validators/memberships";
import { cancelMembership } from "@/services/memberships.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "memberships.manage");
    const { id } = await context.params;
    const membershipId = parseBigIntId(id, "membership ID");
    const body = await parseJsonBody(request, cancelMembershipSchema);
    const meta = getClientMetadata(request);
    const membership = await cancelMembership(membershipId, body, auth, meta);
    return ok({ membership }, "Membership cancelled");
  }
);
