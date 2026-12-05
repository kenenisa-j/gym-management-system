import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { listEquipmentTypes } from "@/services/exercises.service";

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
  const auth = await requireAuth(request);
  const equipmentTypes = await listEquipmentTypes(
    auth,
    resolveLangParam(request)
  );
  return ok({ equipmentTypes }, "Equipment types retrieved");
});
