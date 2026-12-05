import { NextRequest } from "next/server";
import { parseQuery } from "@/lib/http/request";
import { paginated, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { listUsersQuerySchema } from "@/validators/users-staff";
import { listUsers } from "@/services/users-staff.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requirePermission(request, "staff.manage");
  const query = parseQuery(request, listUsersQuerySchema);
  const result = await listUsers(query);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Users retrieved"
  );
});
