import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import {
  planTranslationLangSchema,
  upsertPlanTranslationSchema,
} from "@/validators/plans";
import { upsertPlanTranslation } from "@/services/plans.service";

export const PUT = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string; lang: string }> }
  ) => {
    const auth = await requirePermission(request, "plans.manage");
    const { id, lang: rawLang } = await context.params;
    const planId = parseBigIntId(id, "plan ID");
    const lang = planTranslationLangSchema.parse(rawLang);
    const body = await parseJsonBody(request, upsertPlanTranslationSchema);
    const meta = getClientMetadata(request);
    const translation = await upsertPlanTranslation(
      planId,
      lang,
      body,
      auth,
      meta
    );
    return ok({ translation }, "Plan translation saved");
  }
);
