import { NextRequest, NextResponse } from "next/server";
import {
  clearSessionCookies,
  readSessionTokens,
  setSessionCookies,
} from "@/lib/auth/cookies";
import { resolveAuthenticatedUser } from "@/lib/auth/session";
import { en } from "@/messages/en";

/**
 * BFF authenticated profile route (`GET /api/auth/me`).
 * Refreshes rotated tokens transparently and never returns raw JWTs to browser JS.
 */
export async function GET(request: NextRequest) {
  const tokens = readSessionTokens(request.cookies);
  const resolved = await resolveAuthenticatedUser(tokens);

  if (!resolved.user) {
    const response = NextResponse.json(
      {
        success: false,
        message: en.auth.errors.UNAUTHORIZED,
        error: { code: "UNAUTHORIZED" },
      },
      { status: 401 },
    );
    if (resolved.shouldClearCookies) {
      clearSessionCookies(response);
    }
    return response;
  }

  const response = NextResponse.json(
    {
      success: true,
      data: { user: resolved.user },
    },
    { status: 200 },
  );

  if (resolved.refreshedTokens) {
    setSessionCookies(response, {
      accessToken: resolved.refreshedTokens.accessToken,
      refreshToken: resolved.refreshedTokens.refreshToken,
      expiresIn: resolved.refreshedTokens.expiresIn,
      rememberMe: tokens.rememberMe,
    });
  }

  return response;
}
