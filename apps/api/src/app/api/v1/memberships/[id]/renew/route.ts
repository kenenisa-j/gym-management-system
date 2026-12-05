import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { created, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { renewMembershipSchema } from "@/validators/memberships";
import { renewMembership } from "@/services/memberships.service";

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
      ? await parseJsonBody(request, renewMembershipSchema)
      : {};
    const meta = getClientMetadata(request);
    const membership = await renewMembership(membershipId, body, auth, meta);
    return created({ membership }, "Membership renewed successfully");
  }
);
