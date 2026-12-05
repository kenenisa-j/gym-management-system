import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { clearRefreshTokenCookie } from "@/lib/auth/cookies";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { passwordResetConfirmSchema } from "@/validators/auth";
import { confirmPasswordReset } from "@/services/auth.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const meta = getClientMetadata(request);
  const body = await parseJsonBody(request, passwordResetConfirmSchema);

  checkRateLimit({
    key: `pw-reset-confirm:${meta.ipAddress ?? "unknown"}:${body.identifier.toLowerCase()}`,
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });

  await confirmPasswordReset(body, meta);

  const response = ok({ reset: true }, "Password has been reset successfully");
  clearRefreshTokenCookie(response);
  return response;
});
