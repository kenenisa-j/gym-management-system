import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { getGymBusySummary } from "@/services/attendance.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requireAuth(request);
  const busy = await getGymBusySummary();
  return ok({ busy }, "Gym busy status retrieved");
});
