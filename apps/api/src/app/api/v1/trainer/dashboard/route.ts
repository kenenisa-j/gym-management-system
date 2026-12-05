import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { getTrainerDashboard } from "@/services/trainers.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "progress.read");
  const dashboard = await getTrainerDashboard(auth);
  return ok(dashboard, "Trainer dashboard retrieved");
});
