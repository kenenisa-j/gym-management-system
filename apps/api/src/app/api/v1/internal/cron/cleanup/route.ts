import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { verifyCronAuthorization } from "@/services/notifications.service";
import { runCleanupJob } from "@/services/cron.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  verifyCronAuthorization(request.headers.get("authorization"));
  const result = await runCleanupJob();
  return ok(result, "Cleanup job completed");
});
