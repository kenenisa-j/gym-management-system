import { NextRequest } from "next/server";
import { z } from "zod";
import { getClientMetadata } from "@/lib/http/request";
import { created, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { ValidationError } from "@/lib/errors/app-error";
import { parseBigIntId } from "@/validators/users-staff";
import { positiveIdSchema } from "@/validators/workout-plans";
import { duplicateWorkoutPlan } from "@/services/workout-plans.service";

const duplicatePlanBodySchema = z.object({
  trainer_id: positiveIdSchema.optional(),
});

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

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "workout_plans.manage");
    const { id } = await context.params;
    const planId = parseBigIntId(id, "workout plan ID");

    let trainerId: number | undefined;
    const raw = await request.text();
    if (raw.trim().length > 0) {
      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        throw new ValidationError("Invalid JSON request body");
      }
      trainerId = duplicatePlanBodySchema.parse(json).trainer_id;
    }

    const meta = getClientMetadata(request);
    const plan = await duplicateWorkoutPlan(
      planId,
      auth,
      meta,
      trainerId,
      resolveLangParam(request)
    );
    return created({ plan }, "Workout plan duplicated");
  }
);
