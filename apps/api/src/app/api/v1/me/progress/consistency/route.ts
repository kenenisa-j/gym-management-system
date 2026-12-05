import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireRole } from "@/lib/auth/guards";
import { getMyConsistency } from "@/services/progress.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireRole(request, ["member"]);
  const consistency = await getMyConsistency(auth);
  return ok(consistency, "My workout consistency retrieved");
});
