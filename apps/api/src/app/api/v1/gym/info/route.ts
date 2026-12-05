import { NextRequest } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getGymInfo } from "@/services/attendance.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const meta = getClientMetadata(request);
  checkRateLimit({
    key: `gym-info:${meta.ipAddress ?? "unknown"}`,
    limit: 60,
    windowMs: 60_000,
  });

  const info = await getGymInfo();
  return ok(info, "Gym info retrieved");
});
