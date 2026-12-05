import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { pushTokenValueSchema } from "@/validators/notifications";
import { removePushToken } from "@/services/notifications.service";

export const DELETE = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ token: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { token: rawToken } = await context.params;
    const token = pushTokenValueSchema.parse(decodeURIComponent(rawToken));
    const result = await removePushToken(token, auth);
    return ok(result, "Push token removed");
  }
);
