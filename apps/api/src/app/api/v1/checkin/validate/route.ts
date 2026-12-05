import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { validateQrSchema } from "@/validators/attendance";
import { validateQrToken } from "@/services/attendance.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const meta = getClientMetadata(request);
  checkRateLimit({
    key: `checkin-validate:${meta.ipAddress ?? "unknown"}`,
    limit: 30,
    windowMs: 60_000,
  });

  const body = await parseJsonBody(request, validateQrSchema);
  const result = await validateQrToken(body);
  return ok(result, "QR validation completed");
});
