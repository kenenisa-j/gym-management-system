import { NextRequest } from "next/server";
import {
  getClientMetadata,
  parseJsonBody,
  parseQuery,
} from "@/lib/http/request";
import { created, paginated, withErrorHandling } from "@/lib/http/response";
import { requireAuth, requirePermission } from "@/lib/auth/guards";
import { createPlanSchema, listPlansQuerySchema } from "@/validators/plans";
import { createPlan, listPlans } from "@/services/plans.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const query = parseQuery(request, listPlansQuerySchema);
  const result = await listPlans(query, auth);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Membership plans retrieved"
  );
});

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "plans.manage");
  const body = await parseJsonBody(request, createPlanSchema);
  const meta = getClientMetadata(request);
  const plan = await createPlan(body, auth, meta);
  return created({ plan }, "Membership plan created");
});
