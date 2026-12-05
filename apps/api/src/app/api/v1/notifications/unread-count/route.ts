import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { getUnreadNotificationCount } from "@/services/notifications.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const result = await getUnreadNotificationCount(auth);
  return ok(result, "Unread notification count retrieved");
});
