import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId, updateUserStatusSchema } from "@/validators/users-staff";
import { updateUserStatus } from "@/services/users-staff.service";

export const PATCH = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "staff.manage");
    const { id } = await context.params;
    const userId = parseBigIntId(id, "user ID");
    const body = await parseJsonBody(request, updateUserStatusSchema);
    const meta = getClientMetadata(request);
    const user = await updateUserStatus(userId, body, auth, meta);
    return ok({ user }, "User status updated");
  }
);
