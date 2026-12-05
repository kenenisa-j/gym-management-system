import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { getOwnAssignedTrainer } from "@/services/trainers.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const result = await getOwnAssignedTrainer(auth);
  return ok(result, "Assigned trainer retrieved");
});
