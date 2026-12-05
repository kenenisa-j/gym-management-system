import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { verifyCronAuthorization } from "@/services/notifications.service";
import { runAutoCloseVisitsJob } from "@/services/cron.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  verifyCronAuthorization(request.headers.get("authorization"));
  const result = await runAutoCloseVisitsJob();
  return ok(result, "Auto-close visits job completed");
});
