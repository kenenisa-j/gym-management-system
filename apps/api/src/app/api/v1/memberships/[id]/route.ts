import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { getMembershipById } from "@/services/memberships.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const membershipId = parseBigIntId(id, "membership ID");
    const membership = await getMembershipById(membershipId, auth);
    return ok({ membership }, "Membership retrieved");
  }
);
