import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { markAllNotificationsRead } from "@/services/notifications.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const result = await markAllNotificationsRead(auth);
  return ok(result, "All notifications marked as read");
});
