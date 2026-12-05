import { NextRequest } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { setPlanActiveStatus } from "@/services/plans.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "plans.manage");
    const { id } = await context.params;
    const planId = parseBigIntId(id, "plan ID");
    const meta = getClientMetadata(request);
    const plan = await setPlanActiveStatus(planId, false, auth, meta);
    return ok({ plan }, "Membership plan deactivated");
  }
);
