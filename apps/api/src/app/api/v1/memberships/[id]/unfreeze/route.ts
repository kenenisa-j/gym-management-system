import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { unfreezeMembershipSchema } from "@/validators/memberships";
import { unfreezeMembership } from "@/services/memberships.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "memberships.manage");
    const { id } = await context.params;
    const membershipId = parseBigIntId(id, "membership ID");
    const contentType = request.headers.get("content-type") ?? "";
    const body = contentType.includes("application/json")
      ? await parseJsonBody(request, unfreezeMembershipSchema)
      : {};
    const meta = getClientMetadata(request);
    const membership = await unfreezeMembership(membershipId, body, auth, meta);
    return ok({ membership }, "Membership unfrozen");
  }
);
