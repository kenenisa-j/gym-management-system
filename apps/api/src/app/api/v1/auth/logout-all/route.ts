import { NextRequest } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { clearRefreshTokenCookie } from "@/lib/auth/cookies";
import { logoutAllSessions } from "@/services/auth.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const meta = getClientMetadata(request);
  const result = await logoutAllSessions(auth.userId, meta);

  const response = ok(result, "All sessions revoked");
  clearRefreshTokenCookie(response);
  return response;
});
