import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireRole } from "@/lib/auth/guards";
import { getMyTodayWorkout } from "@/services/workout-plans.service";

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
  const auth = await requireRole(request, ["member"]);
  const result = await getMyTodayWorkout(auth, resolveLangParam(request));
  return ok(result, "Today's workout retrieved");
});
