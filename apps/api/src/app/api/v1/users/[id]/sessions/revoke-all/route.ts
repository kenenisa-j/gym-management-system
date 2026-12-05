import { NextRequest } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { revokeAllUserSessions } from "@/services/users-staff.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const userId = parseBigIntId(id, "user ID");
    const meta = getClientMetadata(request);
    const result = await revokeAllUserSessions(userId, auth, meta);
    return ok(result, "All user sessions revoked");
  }
);
