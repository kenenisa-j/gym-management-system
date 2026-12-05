import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { authCodeRequestSchema } from "@/validators/auth";
import { requestAuthCode } from "@/services/auth.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const meta = getClientMetadata(request);
  const body = await parseJsonBody(request, authCodeRequestSchema);

  checkRateLimit({
    key: `pw-reset-req:${meta.ipAddress ?? "unknown"}:${body.identifier.toLowerCase()}`,
    limit: 5,
    windowMs: 15 * 60 * 1000,
  });

  const result = await requestAuthCode(body, "password_reset", meta);
  return ok(
    result,
    "If an eligible account exists, a password reset code has been sent"
  );
});
