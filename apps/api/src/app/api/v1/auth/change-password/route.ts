import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { changePasswordSchema } from "@/validators/auth";
import { changePassword } from "@/services/auth.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const meta = getClientMetadata(request);
  const body = await parseJsonBody(request, changePasswordSchema);

  await changePassword(auth.userId, body, meta);
  return ok({ changed: true }, "Password changed successfully");
});
