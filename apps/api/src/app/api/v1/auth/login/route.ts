import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { setRefreshTokenCookie } from "@/lib/auth/cookies";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { loginSchema } from "@/validators/auth";
import { loginUser } from "@/services/auth.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const meta = getClientMetadata(request);
  checkRateLimit({
    key: `login-ip:${meta.ipAddress ?? "unknown"}`,
    limit: 50,
    windowMs: 15 * 60 * 1000,
  });

  const body = await parseJsonBody(request, loginSchema);

  checkRateLimit({
    key: `login:${meta.ipAddress ?? "unknown"}:${body.identifier.toLowerCase()}`,
    limit: 15,
    windowMs: 15 * 60 * 1000,
  });

  const result = await loginUser(body, meta);

  const response = ok(
    {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: result.expiresIn,
    },
    "Login successful"
  );

  setRefreshTokenCookie(response, result.refreshToken, result.refreshExpiresAt);
  return response;
});
