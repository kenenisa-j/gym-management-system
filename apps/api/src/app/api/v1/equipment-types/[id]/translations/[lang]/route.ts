import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseSmallIntId } from "@/validators/users-staff";
import {
  translationLangSchema,
  upsertNamedTranslationSchema,
} from "@/validators/exercises";
import { upsertEquipmentTranslation } from "@/services/exercises.service";

export const PUT = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string; lang: string }> }
  ) => {
    const auth = await requirePermission(request, "exercises.manage");
    const { id, lang: rawLang } = await context.params;
    const equipmentTypeId = parseSmallIntId(id, "equipment type ID");
    const lang = translationLangSchema.parse(rawLang);
    const body = await parseJsonBody(request, upsertNamedTranslationSchema);
    const meta = getClientMetadata(request);
    const translation = await upsertEquipmentTranslation(
      equipmentTypeId,
      lang,
      body,
      auth,
      meta
    );
    return ok({ translation }, "Equipment type translation saved");
  }
);
