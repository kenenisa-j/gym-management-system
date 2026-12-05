import { NextRequest } from "next/server";
import { parseQuery } from "@/lib/http/request";
import { paginated, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { listNotificationsQuerySchema } from "@/validators/notifications";
import { listMyNotifications } from "@/services/notifications.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const query = parseQuery(request, listNotificationsQuerySchema);
  const result = await listMyNotifications(query, auth);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Notifications retrieved"
  );
});
