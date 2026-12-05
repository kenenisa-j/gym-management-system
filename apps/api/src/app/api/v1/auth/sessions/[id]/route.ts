import { NextRequest } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { ValidationError } from "@/lib/errors/app-error";
import { requireAuth } from "@/lib/auth/guards";
import { revokeSessionById } from "@/services/auth.service";

export const DELETE = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;

    let sessionId: bigint;
    try {
      sessionId = BigInt(id);
      if (sessionId <= BigInt(0)) throw new Error();
    } catch {
      throw new ValidationError("Invalid session ID");
    }

    const meta = getClientMetadata(request);
    await revokeSessionById(auth.userId, sessionId, meta);
    return ok({ revoked: true }, "Session revoked");
  }
);
