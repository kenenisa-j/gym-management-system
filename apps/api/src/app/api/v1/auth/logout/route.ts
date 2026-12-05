import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import {
  clearRefreshTokenCookie,
  getRefreshTokenFromRequest,
} from "@/lib/auth/cookies";
import { logoutSchema } from "@/validators/auth";
import { logoutSession } from "@/services/auth.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const meta = getClientMetadata(request);
  let bodyToken: string | undefined;

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = await parseJsonBody(request, logoutSchema);
    bodyToken = body.refreshToken;
  }

  const rawToken = getRefreshTokenFromRequest(request, bodyToken);
  await logoutSession(rawToken, meta);

  const response = ok({ loggedOut: true }, "Logged out successfully");
  clearRefreshTokenCookie(response);
  return response;
});
