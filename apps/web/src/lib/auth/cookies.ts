import type { NextResponse } from "next/server";
import { isSessionCookieSecure } from "@/lib/api/config";

export const AUTH_COOKIE_NAMES = {
  accessToken: "gms_web_access",
  refreshToken: "gms_web_refresh",
  rememberMe: "gms_web_remember",
} as const;

/**
 * Matches the backend's 30-day refresh token TTL when persistent sign-in is selected.
 */
export const REMEMBER_ME_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const DEFAULT_ACCESS_MAX_AGE_SECONDS = 15 * 60;

export interface CookieStoreReader {
  get(name: string): { value: string } | undefined;
}

export interface SessionTokens {
  accessToken: string | null;
  refreshToken: string | null;
  rememberMe: boolean;
}

export interface CookieWriteOptions {
  httpOnly: true;
  sameSite: "lax";
  path: "/";
  secure: boolean;
  maxAge?: number;
}

/**
 * Builds cookie attributes for `httpOnly` session tokens based on `rememberMe`.
 * When `rememberMe` is false, `maxAge` is omitted so the browser uses a session cookie.
 */
export function buildAuthCookieOptions(options: {
  rememberMe: boolean;
  maxAgeSeconds?: number;
}): CookieWriteOptions {
  const base: CookieWriteOptions = {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isSessionCookieSecure(),
  };

  if (options.rememberMe && options.maxAgeSeconds && options.maxAgeSeconds > 0) {
    base.maxAge = options.maxAgeSeconds;
  }

  return base;
}

/**
 * Reads web authentication cookies from Next.js `cookies()` or `NextRequest.cookies`.
 */
export function readSessionTokens(store: CookieStoreReader): SessionTokens {
  const accessToken = store.get(AUTH_COOKIE_NAMES.accessToken)?.value ?? null;
  const refreshToken = store.get(AUTH_COOKIE_NAMES.refreshToken)?.value ?? null;
  const rememberMe = store.get(AUTH_COOKIE_NAMES.rememberMe)?.value === "1";

  return {
    accessToken: accessToken && accessToken.length > 0 ? accessToken : null,
    refreshToken: refreshToken && refreshToken.length > 0 ? refreshToken : null,
    rememberMe,
  };
}

/**
 * Persists rotated access/refresh tokens in `httpOnly` cookies on a `NextResponse`.
 */
export function setSessionCookies(
  response: NextResponse,
  tokens: {
    accessToken: string;
    refreshToken: string;
    expiresIn?: number;
    rememberMe: boolean;
  },
): void {
  const accessMaxAge =
    typeof tokens.expiresIn === "number" && tokens.expiresIn > 0
      ? tokens.expiresIn
      : DEFAULT_ACCESS_MAX_AGE_SECONDS;

  response.cookies.set(
    AUTH_COOKIE_NAMES.accessToken,
    tokens.accessToken,
    buildAuthCookieOptions({
      rememberMe: tokens.rememberMe,
      maxAgeSeconds: accessMaxAge,
    }),
  );

  response.cookies.set(
    AUTH_COOKIE_NAMES.refreshToken,
    tokens.refreshToken,
    buildAuthCookieOptions({
      rememberMe: tokens.rememberMe,
      maxAgeSeconds: REMEMBER_ME_MAX_AGE_SECONDS,
    }),
  );

  response.cookies.set(
    AUTH_COOKIE_NAMES.rememberMe,
    tokens.rememberMe ? "1" : "0",
    buildAuthCookieOptions({
      rememberMe: tokens.rememberMe,
      maxAgeSeconds: REMEMBER_ME_MAX_AGE_SECONDS,
    }),
  );
}

/**
 * Clears all web authentication cookies on a `NextResponse`.
 */
export function clearSessionCookies(response: NextResponse): void {
  const expiredOptions: CookieWriteOptions = {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isSessionCookieSecure(),
    maxAge: 0,
  };

  response.cookies.set(AUTH_COOKIE_NAMES.accessToken, "", expiredOptions);
  response.cookies.set(AUTH_COOKIE_NAMES.refreshToken, "", expiredOptions);
  response.cookies.set(AUTH_COOKIE_NAMES.rememberMe, "", expiredOptions);
}
