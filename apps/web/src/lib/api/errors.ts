import { en } from "@/messages/en";
import type { ApiErrorEnvelope, ApiFieldErrorDetail } from "./types";

const KNOWN_ERROR_MESSAGES: Record<string, string> = en.auth.errors;
const CODES_WITH_BACKEND_MESSAGE = new Set(["FORBIDDEN", "CONFLICT"]);
const GENERIC_STUBS = new Set([
  "forbidden",
  "conflict",
  "error",
  "request failed",
]);

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors: Record<string, string>;
  readonly details: ApiFieldErrorDetail[] | Record<string, unknown> | undefined;

  constructor(options: {
    status: number;
    code: string;
    message?: string;
    details?: ApiFieldErrorDetail[] | Record<string, unknown>;
  }) {
    const resolvedMessage = resolveApiErrorMessage(options.code, options.message);
    super(resolvedMessage);
    this.name = "ApiClientError";
    this.status = options.status;
    this.code = options.code;
    this.details = options.details;
    this.fieldErrors = extractFieldErrors(options.details);
  }
}

/**
 * Maps a backend error code to a safe user-facing message from en.ts.
 * Preserves specific backend messages for domain errors (e.g. frozen
 * membership on check-in, duplicate phone/email on registration).
 */
export function resolveApiErrorMessage(
  code?: string,
  fallbackMessage?: string,
): string {
  const trimmedFallback = fallbackMessage?.trim();

  if (
    code &&
    CODES_WITH_BACKEND_MESSAGE.has(code) &&
    trimmedFallback &&
    !GENERIC_STUBS.has(trimmedFallback.toLowerCase())
  ) {
    return trimmedFallback;
  }
  if (code && code in KNOWN_ERROR_MESSAGES) {
    return KNOWN_ERROR_MESSAGES[code];
  }
  if (trimmedFallback) {
    return trimmedFallback;
  }
  return en.auth.errors.UNKNOWN_ERROR;
}

/**
 * Extracts per-field validation errors from backend `error.details`.
 */
export function extractFieldErrors(
  details?: ApiFieldErrorDetail[] | Record<string, unknown>,
): Record<string, string> {
  if (!Array.isArray(details)) {
    return {};
  }

  const mapped: Record<string, string> = {};
  for (const item of details) {
    if (
      item &&
      typeof item.field === "string" &&
      item.field.length > 0 &&
      typeof item.message === "string" &&
      item.message.length > 0 &&
      !(item.field in mapped)
    ) {
      mapped[item.field] = item.message;
    }
  }
  return mapped;
}

/**
 * Builds an ApiClientError from a parsed backend error payload or HTTP status.
 */
export function createApiErrorFromEnvelope(
  status: number,
  payload: Partial<ApiErrorEnvelope> | null,
): ApiClientError {
  const code = payload?.error?.code ?? inferCodeFromStatus(status);
  return new ApiClientError({
    status,
    code,
    message: payload?.message,
    details: payload?.error?.details,
  });
}

function inferCodeFromStatus(status: number): string {
  if (status === 401) return "UNAUTHORIZED";
  if (status === 403) return "FORBIDDEN";
  if (status === 423) return "ACCOUNT_LOCKED";
  if (status === 429) return "RATE_LIMITED";
  if (status >= 500) return "INTERNAL_ERROR";
  return "UNKNOWN_ERROR";
}