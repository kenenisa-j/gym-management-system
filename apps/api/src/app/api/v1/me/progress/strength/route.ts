import { NextRequest } from "next/server";
import { parseQuery } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireRole } from "@/lib/auth/guards";
import { strengthProgressQuerySchema } from "@/validators/progress";
import { getMyStrengthProgress } from "@/services/progress.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireRole(request, ["member"]);
  const query = parseQuery(request, strengthProgressQuerySchema);
  const points = await getMyStrengthProgress(query, auth);
  return ok({ points }, "My strength progress retrieved");
});
