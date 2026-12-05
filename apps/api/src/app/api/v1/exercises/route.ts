import { NextRequest } from "next/server";
import {
  getClientMetadata,
  parseJsonBody,
  parseQuery,
} from "@/lib/http/request";
import { created, paginated, withErrorHandling } from "@/lib/http/response";
import { requireAuth, requirePermission } from "@/lib/auth/guards";
import {
  createExerciseSchema,
  listExercisesQuerySchema,
} from "@/validators/exercises";
import { createExercise, listExercises } from "@/services/exercises.service";

function parseAcceptLanguage(
  request: NextRequest
): "en" | "am" | "om" | undefined {
  const header = request.headers.get("accept-language")?.toLowerCase().trim();
  if (!header) return undefined;
  const primary = header.split(",")[0]?.split("-")[0]?.trim();
  if (primary === "am" || primary === "om" || primary === "en") {
    return primary;
  }
  return undefined;
}

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const parsed = parseQuery(request, listExercisesQuerySchema);
  const query = {
    ...parsed,
    lang: parsed.lang ?? parseAcceptLanguage(request),
  };
  const result = await listExercises(query, auth);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Exercises retrieved"
  );
});

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "exercises.manage");
  const body = await parseJsonBody(request, createExerciseSchema);
  const meta = getClientMetadata(request);
  const exercise = await createExercise(body, auth, meta);
  return created({ exercise }, "Exercise created");
});
