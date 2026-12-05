import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireRole } from "@/lib/auth/guards";
import { listMyMeasurements } from "@/services/progress.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireRole(request, ["member"]);
  const measurements = await listMyMeasurements(auth);
  return ok({ measurements }, "My measurements retrieved");
});
