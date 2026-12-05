import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { replaceWorkoutPlanSchema } from "@/validators/workout-plans";
import {
  getWorkoutPlanById,
  replaceWorkoutPlan,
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

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "workout_plans.manage");
    const { id } = await context.params;
    const planId = parseBigIntId(id, "workout plan ID");
    const plan = await getWorkoutPlanById(
      planId,
      auth,
      resolveLangParam(request)
    );
    return ok({ plan }, "Workout plan retrieved");
  }
);

export const PUT = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "workout_plans.manage");
    const { id } = await context.params;
    const planId = parseBigIntId(id, "workout plan ID");
    const body = await parseJsonBody(request, replaceWorkoutPlanSchema);
    const meta = getClientMetadata(request);
    const plan = await replaceWorkoutPlan(
      planId,
      body,
      auth,
      meta,
      resolveLangParam(request)
    );
    return ok({ plan }, "Workout plan updated");
  }
);
