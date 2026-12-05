import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import {
  runExpiryNotificationsJob,
  verifyCronAuthorization,
} from "@/services/notifications.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  verifyCronAuthorization(request.headers.get("authorization"));
  const result = await runExpiryNotificationsJob();
  return ok(result, "Expiry notifications job completed");
});
