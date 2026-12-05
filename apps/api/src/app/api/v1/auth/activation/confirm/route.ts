import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { setRefreshTokenCookie } from "@/lib/auth/cookies";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { activationConfirmSchema } from "@/validators/auth";
import { confirmActivation } from "@/services/auth.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const meta = getClientMetadata(request);
  const body = await parseJsonBody(request, activationConfirmSchema);

  checkRateLimit({
    key: `activation-confirm:${meta.ipAddress ?? "unknown"}:${body.identifier.toLowerCase()}`,
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });

  const result = await confirmActivation(body, meta);

  const response = ok(
    {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: result.expiresIn,
    },
    "Account activated successfully"
  );

  setRefreshTokenCookie(response, result.refreshToken, result.refreshExpiresAt);
  return response;
});
