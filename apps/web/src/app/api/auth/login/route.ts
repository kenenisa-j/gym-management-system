import { NextRequest, NextResponse } from "next/server";
import { ApiClientError } from "@/lib/api/errors";
import type { LoginRequestPayload } from "@/lib/api/types";
import { setSessionCookies } from "@/lib/auth/cookies";
import { loginWithBackend } from "@/lib/auth/session";
import { validateSignInInput } from "@/lib/auth/validation";
import { en } from "@/messages/en";

/**
 * BFF sign-in route (`POST /api/auth/login`).
 * Exchanges credentials with the backend and stores tokens strictly in httpOnly cookies.
 */
export async function POST(request: NextRequest) {
  let body: Partial<LoginRequestPayload>;
  try {
    body = (await request.json()) as Partial<LoginRequestPayload>;
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: en.auth.errors.VALIDATION_ERROR,
        error: { code: "VALIDATION_ERROR", fieldErrors: {} },
      },
      { status: 400 },
    );
  }

  const identifier = typeof body.identifier === "string" ? body.identifier : "";
  const password = typeof body.password === "string" ? body.password : "";
  const rememberMe = body.rememberMe === true;
  const userAgent = request.headers.get("user-agent");

  const validationErrors = validateSignInInput({ identifier, password });
  if (validationErrors.identifier || validationErrors.password) {
    return NextResponse.json(
      {
        success: false,
        message: en.auth.errors.VALIDATION_ERROR,
        error: {
          code: "VALIDATION_ERROR",
          fieldErrors: validationErrors,
        },
      },
      { status: 400 },
    );
  }

  try {
    const authData = await loginWithBackend({
      identifier,
      password,
      deviceInfo: userAgent ? `web (${userAgent.slice(0, 120)})` : "web",
    });

    const response = NextResponse.json(
      {
        success: true,
        data: {
          user: authData.user,
        },
      },
      { status: 200 },
    );

    setSessionCookies(response, {
      accessToken: authData.accessToken,
      refreshToken: authData.refreshToken,
      expiresIn: authData.expiresIn,
      rememberMe,
    });

    return response;
  } catch (error) {
    if (error instanceof ApiClientError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
          error: {
            code: error.code,
            fieldErrors: error.fieldErrors,
          },
        },
        { status: error.status },
      );
    }

    return NextResponse.json(
      {
        success: false,
        message: en.auth.errors.UNKNOWN_ERROR,
        error: {
          code: "UNKNOWN_ERROR",
          fieldErrors: {},
        },
      },
      { status: 500 },
    );
  }
}
