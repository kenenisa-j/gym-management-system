import { NextRequest } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { unlockUserAccount } from "@/services/users-staff.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "staff.manage");
    const { id } = await context.params;
    const userId = parseBigIntId(id, "user ID");
    const meta = getClientMetadata(request);
    const user = await unlockUserAccount(userId, auth, meta);
    return ok({ user }, "User account unlocked");
  }
);
