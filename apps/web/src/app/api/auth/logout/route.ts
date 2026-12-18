import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookies, readSessionTokens } from "@/lib/auth/cookies";
import { logoutFromBackend } from "@/lib/auth/session";

/**
 * BFF sign-out route (`POST /api/auth/logout`).
 * Revokes the backend session if possible and always clears local auth cookies.
 */
export async function POST(request: NextRequest) {
  const tokens = readSessionTokens(request.cookies);
  await logoutFromBackend(tokens.refreshToken);

  const response = NextResponse.json(
    {
      success: true,
      data: { loggedOut: true },
    },
    { status: 200 },
  );

  clearSessionCookies(response);
  return response;
}
