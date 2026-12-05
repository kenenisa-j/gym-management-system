import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth, requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { updatePlanSchema } from "@/validators/plans";
import { getPlanById, updatePlan } from "@/services/plans.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const planId = parseBigIntId(id, "plan ID");
    const langParam = request.nextUrl.searchParams.get("lang");
    const lang =
      langParam === "am" || langParam === "om" || langParam === "en"
        ? langParam
        : undefined;
    const plan = await getPlanById(planId, auth, lang);
    return ok({ plan }, "Membership plan retrieved");
  }
);

export const PATCH = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "plans.manage");
    const { id } = await context.params;
    const planId = parseBigIntId(id, "plan ID");
    const body = await parseJsonBody(request, updatePlanSchema);
    const meta = getClientMetadata(request);
    const plan = await updatePlan(planId, body, auth, meta);
    return ok({ plan }, "Membership plan updated");
  }
);
