import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { markNotificationRead } from "@/services/notifications.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const notificationId = parseBigIntId(id, "notification ID");
    const notification = await markNotificationRead(notificationId, auth);
    return ok({ notification }, "Notification marked as read");
  }
);
