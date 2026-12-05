import { NextRequest } from "next/server";
import { parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { pushTokenSchema } from "@/validators/notifications";
import { registerPushToken } from "@/services/notifications.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const body = await parseJsonBody(request, pushTokenSchema);
  const result = await registerPushToken(body, auth);
  return ok(result, "Push token registered");
});
