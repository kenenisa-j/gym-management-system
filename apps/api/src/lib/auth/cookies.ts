import { NextRequest, NextResponse } from "next/server";

export const REFRESH_COOKIE_NAME = "gms_refresh_token";

export function setRefreshTokenCookie(
  response: NextResponse,
  rawToken: string,
  expiresAt: Date
): void {
  response.cookies.set(REFRESH_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/v1/auth",
    expires: expiresAt,
  });
}

export function clearRefreshTokenCookie(response: NextResponse): void {
  response.cookies.set(REFRESH_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/v1/auth",
    maxAge: 0,
  });
}

export function getRefreshTokenFromRequest(
  request: NextRequest,
  bodyToken?: string
): string | null {
  if (bodyToken && bodyToken.trim().length > 0) {
    return bodyToken.trim();
  }
  const cookie = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
  return cookie && cookie.trim().length > 0 ? cookie.trim() : null;
}
