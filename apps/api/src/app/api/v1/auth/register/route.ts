import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { created, withErrorHandling } from "@/lib/http/response";
import { setRefreshTokenCookie } from "@/lib/auth/cookies";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { registerSchema } from "@/validators/auth";
import { registerMember } from "@/services/auth.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const meta = getClientMetadata(request);
  checkRateLimit({
    key: `register:${meta.ipAddress ?? "unknown"}`,
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });

  const body = await parseJsonBody(request, registerSchema);
  const result = await registerMember(body, meta);

  const response = created(
    {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: result.expiresIn,
    },
    "Registration successful"
  );

  setRefreshTokenCookie(response, result.refreshToken, result.refreshExpiresAt);
  return response;
});
