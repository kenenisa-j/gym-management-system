import { NextRequest } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { deactivateWorkoutPlan } from "@/services/workout-plans.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "workout_plans.manage");
    const { id } = await context.params;
    const planId = parseBigIntId(id, "workout plan ID");
    const meta = getClientMetadata(request);
    const plan = await deactivateWorkoutPlan(planId, auth, meta);
    return ok({ plan }, "Workout plan deactivated");
  }
);
