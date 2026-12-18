import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { apiFetch } from "@/lib/api/client";
import { ApiClientError } from "@/lib/api/errors";
import type {
  AuthUser,
  BackendLoginResponseData,
  BackendLogoutResponseData,
  BackendMeResponseData,
  BackendRefreshResponseData,
  LoginRequestPayload,
} from "@/lib/api/types";
import { readSessionTokens, type SessionTokens } from "./cookies";

export interface AuthenticatedSession {
  user: AuthUser;
  permissions: string[];
}

export interface SessionResolutionResult {
  user: AuthUser | null;
  refreshedTokens: BackendRefreshResponseData | null;
  shouldClearCookies: boolean;
}

const NON_REFRESHABLE_AUTH_CODES = new Set([
  "SESSION_REVOKED",
  "TOKEN_REUSE_DETECTED",
  "FORBIDDEN",
]);

/**
 * Calls the backend `POST /auth/login` endpoint.
 */
export async function loginWithBackend(
  payload: Omit<LoginRequestPayload, "rememberMe">,
): Promise<BackendLoginResponseData> {
  const result = await apiFetch<BackendLoginResponseData>("/auth/login", {
    method: "POST",
    body: {
      identifier: payload.identifier.trim(),
      password: payload.password,
      ...(payload.deviceInfo ? { deviceInfo: payload.deviceInfo } : {}),
    },
  });
  return result.data;
}

/**
 * Calls the backend `POST /auth/refresh` endpoint to rotate the refresh token.
 */
export async function refreshWithBackend(
  refreshToken: string,
  deviceInfo?: string | null,
): Promise<BackendRefreshResponseData> {
  const result = await apiFetch<BackendRefreshResponseData>("/auth/refresh", {
    method: "POST",
    body: {
      refreshToken,
      ...(deviceInfo ? { deviceInfo } : {}),
    },
  });
  return result.data;
}

/**
 * Calls the backend `POST /auth/logout` endpoint.
 * Does not throw if revocation fails remotely so local cookies are always cleared.
 */
export async function logoutFromBackend(
  refreshToken: string | null,
): Promise<boolean> {
  if (!refreshToken) {
    return true;
  }

  try {
    const result = await apiFetch<BackendLogoutResponseData>("/auth/logout", {
      method: "POST",
      body: { refreshToken },
    });
    return Boolean(result.data?.loggedOut ?? true);
  } catch {
    return false;
  }
}

/**
 * Fetches the authenticated user's profile and permission list using `GET /auth/me`.
 */
export async function fetchCurrentUser(accessToken: string): Promise<AuthUser> {
  const result = await apiFetch<BackendMeResponseData>("/auth/me", {
    method: "GET",
    accessToken,
  });
  return result.data.user;
}

/**
 * Determines whether a failed backend call qualifies for a single refresh-token retry.
 */
export function shouldAttemptRefresh(error: unknown): boolean {
  if (!(error instanceof ApiClientError)) {
    return false;
  }
  if (error.status !== 401) {
    return false;
  }
  return !NON_REFRESHABLE_AUTH_CODES.has(error.code);
}

/**
 * Resolves the active user from web cookies, rotating the refresh token at most once if needed.
 */
export async function resolveAuthenticatedUser(
  tokens: Pick<SessionTokens, "accessToken" | "refreshToken">,
): Promise<SessionResolutionResult> {
  if (!tokens.accessToken && !tokens.refreshToken) {
    return {
      user: null,
      refreshedTokens: null,
      shouldClearCookies: false,
    };
  }

  if (tokens.accessToken) {
    try {
      const user = await fetchCurrentUser(tokens.accessToken);
      return {
        user,
        refreshedTokens: null,
        shouldClearCookies: false,
      };
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (!shouldAttemptRefresh(error) || !tokens.refreshToken) {
          return {
            user: null,
            refreshedTokens: null,
            shouldClearCookies: error.status === 401 || error.status === 403,
          };
        }
      } else {
        return {
          user: null,
          refreshedTokens: null,
          shouldClearCookies: false,
        };
      }
    }
  }

  if (!tokens.refreshToken) {
    return {
      user: null,
      refreshedTokens: null,
      shouldClearCookies: true,
    };
  }

  try {
    const refreshedTokens = await refreshWithBackend(tokens.refreshToken);
    const user = await fetchCurrentUser(refreshedTokens.accessToken);
    return {
      user,
      refreshedTokens,
      shouldClearCookies: false,
    };
  } catch (error) {
    const isAuthRejection =
      error instanceof ApiClientError &&
      (error.status === 401 || error.status === 403);
    return {
      user: null,
      refreshedTokens: null,
      shouldClearCookies: isAuthRejection,
    };
  }
}

/**
 * Per-request memoized session lookup for Server Components.
 * Never writes cookies because Next.js forbids mutating cookies during render.
 */
export const getSession = cache(async (): Promise<AuthenticatedSession | null> => {
  const cookieStore = await cookies();
  const tokens = readSessionTokens(cookieStore);
  const resolved = await resolveAuthenticatedUser(tokens);
  if (!resolved.user) {
    return null;
  }

  return {
    user: resolved.user,
    permissions: resolved.user.permissions ?? [],
  };
});

/**
 * Server Component guard that redirects unauthenticated users to the sign-in page.
 */
export async function requireAuthSession(
  redirectTo = "/login",
): Promise<AuthenticatedSession> {
  const session = await getSession();
  if (!session) {
    redirect(redirectTo);
  }
  return session;
}

/**
 * Permission-code check helper (never checks role names).
 */
export function hasPermission(
  session: Pick<AuthenticatedSession, "permissions">,
  permissionCode: string,
): boolean {
  return session.permissions.includes(permissionCode);
}
