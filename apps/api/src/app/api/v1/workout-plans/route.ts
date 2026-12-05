import { NextRequest } from "next/server";
import {
  getClientMetadata,
  parseJsonBody,
  parseQuery,
} from "@/lib/http/request";
import { created, paginated, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import {
  createWorkoutPlanSchema,
  listWorkoutPlansQuerySchema,
} from "@/validators/workout-plans";
import {
  createWorkoutPlan,
  listWorkoutPlans,
} from "@/services/workout-plans.service";

function resolveLangParam(
  request: NextRequest
): "en" | "am" | "om" | undefined {
  const qLang = request.nextUrl.searchParams.get("lang");
  if (qLang === "am" || qLang === "om" || qLang === "en") return qLang;
  const header = request.headers.get("accept-language")?.toLowerCase().trim();
  const primary = header?.split(",")[0]?.split("-")[0]?.trim();
  if (primary === "am" || primary === "om" || primary === "en") return primary;
  return undefined;
}

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requirePermission(request, "workout_plans.manage");
  const query = parseQuery(request, listWorkoutPlansQuerySchema);
  const result = await listWorkoutPlans(query);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Workout plans retrieved"
  );
});

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "workout_plans.manage");
  const body = await parseJsonBody(request, createWorkoutPlanSchema);
  const meta = getClientMetadata(request);
  const plan = await createWorkoutPlan(
    body,
    auth,
    meta,
    resolveLangParam(request)
  );
  return created({ plan }, "Workout plan created");
});
