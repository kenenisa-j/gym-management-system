import { NextRequest, NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { ApiClientError } from "@/lib/api/errors";
import type {
  PasswordResetConfirmData,
  PasswordResetConfirmPayload,
} from "@/lib/api/types";
import { clearSessionCookies } from "@/lib/auth/cookies";
import { validateIdentifier } from "@/lib/auth/validation";
import { en } from "@/messages/en";

/**
 * BFF password reset confirmation (`POST /api/auth/password-reset/confirm`).
 */
export async function POST(request: NextRequest) {
  let body: Partial<PasswordResetConfirmPayload>;
  try {
    body = (await request.json()) as Partial<PasswordResetConfirmPayload>;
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
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

  const fieldErrors: Record<string, string> = {};
  const identifierError = validateIdentifier(identifier);
  if (identifierError) {
    fieldErrors.identifier = identifierError;
  }
  if (code.length === 0) {
    fieldErrors.code = en.auth.validation.codeRequired;
  }
  if (newPassword.length < 8) {
    fieldErrors.newPassword = en.auth.validation.newPasswordMinLength;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return NextResponse.json(
      {
        success: false,
        message: en.auth.errors.VALIDATION_ERROR,
        error: { code: "VALIDATION_ERROR", fieldErrors },
      },
      { status: 400 },
    );
  }

  try {
    const result = await apiFetch<PasswordResetConfirmData>(
      "/auth/password-reset/confirm",
      {
        method: "POST",
        body: {
          identifier: identifier.trim(),
          code,
          newPassword,
        },
      },
    );

    const response = NextResponse.json(
      {
        success: true,
        data: result.data,
      },
      { status: result.status },
    );
    clearSessionCookies(response);
    return response;
  } catch (error) {
    if (error instanceof ApiClientError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
          error: { code: error.code, fieldErrors: error.fieldErrors },
        },
        { status: error.status },
      );
    }

    return NextResponse.json(
      {
        success: false,
        message: en.auth.errors.UNKNOWN_ERROR,
        error: { code: "UNKNOWN_ERROR", fieldErrors: {} },
      },
      { status: 500 },
    );
  }
}
