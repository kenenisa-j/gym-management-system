import { NextRequest, NextResponse } from "next/server";
import { ApiClientError } from "@/lib/api/errors";
import {
  clearSessionCookies,
  readSessionTokens,
  setSessionCookies,
} from "@/lib/auth/cookies";
import { refreshWithBackend } from "@/lib/auth/session";
import { en } from "@/messages/en";

/**
 * BFF refresh route (`POST /api/auth/refresh`).
 * Rotates the httpOnly refresh and access token cookies via backend `/auth/refresh`.
 */
export async function POST(request: NextRequest) {
  const tokens = readSessionTokens(request.cookies);

  if (!tokens.refreshToken) {
    const response = NextResponse.json(
      {
        success: false,
        message: en.auth.errors.MISSING_TOKEN,
        error: { code: "MISSING_TOKEN" },
      },
      { status: 401 },
    );
    clearSessionCookies(response);
    return response;
  }

  try {
    const rotated = await refreshWithBackend(tokens.refreshToken);
    const response = NextResponse.json(
      {
        success: true,
        data: { refreshed: true },
      },
      { status: 200 },
    );

    setSessionCookies(response, {
      accessToken: rotated.accessToken,
      refreshToken: rotated.refreshToken,
      expiresIn: rotated.expiresIn,
      rememberMe: tokens.rememberMe,
    });

    return response;
  } catch (error) {
    const status = error instanceof ApiClientError ? error.status : 401;
    const code = error instanceof ApiClientError ? error.code : "INVALID_TOKEN";
    const message =
      error instanceof ApiClientError
        ? error.message
        : en.auth.errors.INVALID_TOKEN;

    const response = NextResponse.json(
      {
        success: false,
        message,
        error: { code },
      },
      { status },
    );

    if (status === 401 || status === 403) {
      clearSessionCookies(response);
    }

    return response;
  }
}
