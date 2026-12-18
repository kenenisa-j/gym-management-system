import { NextRequest, NextResponse } from "next/server";
import { apiFetch } from "@/lib/api/client";
import { ApiClientError } from "@/lib/api/errors";
import type {
  PasswordResetRequestData,
  PasswordResetRequestPayload,
} from "@/lib/api/types";
import { validateIdentifier } from "@/lib/auth/validation";
import { en } from "@/messages/en";

/**
 * BFF password reset code request (`POST /api/auth/password-reset/request`).
 */
export async function POST(request: NextRequest) {
  let body: Partial<PasswordResetRequestPayload>;
  try {
    body = (await request.json()) as Partial<PasswordResetRequestPayload>;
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
  const identifierError = validateIdentifier(identifier);
  if (identifierError) {
    return NextResponse.json(
      {
        success: false,
        message: en.auth.errors.VALIDATION_ERROR,
        error: {
          code: "VALIDATION_ERROR",
          fieldErrors: { identifier: identifierError },
        },
      },
      { status: 400 },
    );
  }

  const inferredChannel = identifier.includes("@") ? "email" : "sms";

  try {
    const result = await apiFetch<PasswordResetRequestData>(
      "/auth/password-reset/request",
      {
        method: "POST",
        body: {
          identifier: identifier.trim(),
          channel: body.channel ?? inferredChannel,
        },
      },
    );

    return NextResponse.json(
      {
        success: true,
        data: { sent: result.data.sent },
      },
      { status: result.status },
    );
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
