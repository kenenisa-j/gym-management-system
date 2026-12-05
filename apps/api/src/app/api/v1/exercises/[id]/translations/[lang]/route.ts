import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import {
  translationLangSchema,
  upsertExerciseTranslationSchema,
} from "@/validators/exercises";
import { upsertExerciseTranslation } from "@/services/exercises.service";

export const PUT = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string; lang: string }> }
  ) => {
    const auth = await requirePermission(request, "exercises.manage");
    const { id, lang: rawLang } = await context.params;
    const exerciseId = parseBigIntId(id, "exercise ID");
    const lang = translationLangSchema.parse(rawLang);
    const body = await parseJsonBody(request, upsertExerciseTranslationSchema);
    const meta = getClientMetadata(request);
    const translation = await upsertExerciseTranslation(
      exerciseId,
      lang,
      body,
      auth,
      meta
    );
    return ok({ translation }, "Exercise translation saved");
  }
);
