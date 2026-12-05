import { NextRequest } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { revokeUserSession } from "@/services/users-staff.service";

export const DELETE = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string; sessionId: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id, sessionId: rawSessionId } = await context.params;
    const userId = parseBigIntId(id, "user ID");
    const sessionId = parseBigIntId(rawSessionId, "session ID");
    const meta = getClientMetadata(request);
    const result = await revokeUserSession(userId, sessionId, auth, meta);
    return ok(result, "User session revoked");
  }
);
