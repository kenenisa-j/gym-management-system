import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { UnauthorizedError } from "@/lib/errors/app-error";
import {
  getRefreshTokenFromRequest,
  setRefreshTokenCookie,
} from "@/lib/auth/cookies";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { refreshSchema } from "@/validators/auth";
import { refreshSession } from "@/services/auth.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const meta = getClientMetadata(request);
  checkRateLimit({
    key: `refresh:${meta.ipAddress ?? "unknown"}`,
    limit: 30,
    windowMs: 5 * 60 * 1000,
  });

  let body: { refreshToken?: string; deviceInfo?: string | null } = {};
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    body = await parseJsonBody(request, refreshSchema);
  }

  const rawToken = getRefreshTokenFromRequest(request, body.refreshToken);
  if (!rawToken) {
    throw new UnauthorizedError("Refresh token is required", "MISSING_TOKEN");
  }

  const result = await refreshSession(rawToken, body.deviceInfo, meta);

  const response = ok(
    {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: result.expiresIn,
    },
    "Token refreshed"
  );

  setRefreshTokenCookie(response, result.refreshToken, result.refreshExpiresAt);
  return response;
});
