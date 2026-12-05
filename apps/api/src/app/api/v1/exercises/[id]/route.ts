import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth, requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { updateExerciseSchema } from "@/validators/exercises";
import { getExerciseById, updateExercise } from "@/services/exercises.service";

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
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const exerciseId = parseBigIntId(id, "exercise ID");
    const exercise = await getExerciseById(
      exerciseId,
      auth,
      resolveLangParam(request)
    );
    return ok({ exercise }, "Exercise retrieved");
  }
);

export const PATCH = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "exercises.manage");
    const { id } = await context.params;
    const exerciseId = parseBigIntId(id, "exercise ID");
    const body = await parseJsonBody(request, updateExerciseSchema);
    const meta = getClientMetadata(request);
    const exercise = await updateExercise(exerciseId, body, auth, meta);
    return ok({ exercise }, "Exercise updated");
  }
);
