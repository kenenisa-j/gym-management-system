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
    key: `activation-req:${meta.ipAddress ?? "unknown"}:${body.identifier.toLowerCase()}`,
    limit: 5,
    windowMs: 15 * 60 * 1000,
  });

  const result = await requestAuthCode(body, "activation", meta);
  return ok(
    result,
    "If an eligible unactivated account exists, an activation code has been sent"
  );
});
