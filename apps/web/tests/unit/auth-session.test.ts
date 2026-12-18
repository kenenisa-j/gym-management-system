import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/lib/api/types";
import { AUTH_COOKIE_NAMES } from "@/lib/auth/cookies";
import { en } from "@/messages/en";

const { mockCookies, mockRedirect } = vi.hoisted(() => ({
  mockCookies: vi.fn(),
  mockRedirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));

vi.mock("next/headers", () => ({
  cookies: mockCookies,
}));

vi.mock("next/navigation", () => ({
  redirect: mockRedirect,
}));

const SAMPLE_USER: AuthUser = {
  id: "1",
  fullName: "Abebe Bikila",
  phone: "+251911223344",
  email: "owner@gym.local",
  photoUrl: null,
  preferredLanguage: "en",
  status: "active",
  activatedAt: "2026-01-01T00:00:00.000Z",
  lastLoginAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
  role: { code: "owner", name: "Owner" },
  permissions: ["members.read", "members.write"],
  member: null,
};

function makeJsonResponse(
  body: unknown,
  status = 200,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("web auth layer and BFF routes", () => {
  const fetchSpy = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchSpy);
    fetchSpy.mockReset();
    mockCookies.mockReset();
    mockRedirect.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("logs in via /api/auth/login, sets httpOnly cookies, and hides tokens from JSON", async () => {
    fetchSpy.mockResolvedValueOnce(
      makeJsonResponse({
        success: true,
        data: {
          user: SAMPLE_USER,
          accessToken: "jwt-access-1",
          refreshToken: "raw-refresh-1",
          expiresIn: 900,
        },
      }),
    );

    const { POST } = await import("@/app/api/auth/login/route");
    const request = new NextRequest("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        identifier: "owner@gym.local",
        password: "Password123!",
        rememberMe: true,
      }),
    });

    const response = await POST(request);
    const json = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(json).toEqual({ success: true, data: { user: SAMPLE_USER } });
    expect(JSON.stringify(json)).not.toContain("jwt-access-1");
    expect(JSON.stringify(json)).not.toContain("raw-refresh-1");

    const accessCookie = response.cookies.get(AUTH_COOKIE_NAMES.accessToken);
    const refreshCookie = response.cookies.get(AUTH_COOKIE_NAMES.refreshToken);
    const rememberCookie = response.cookies.get(AUTH_COOKIE_NAMES.rememberMe);

    expect(accessCookie?.value).toBe("jwt-access-1");
    expect(accessCookie?.httpOnly).toBe(true);
    expect(accessCookie?.maxAge).toBe(900);
    expect(refreshCookie?.value).toBe("raw-refresh-1");
    expect(refreshCookie?.httpOnly).toBe(true);
    expect(rememberCookie?.value).toBe("1");
  });

  it("omits persistent maxAge when rememberMe is false and maps backend errors", async () => {
    fetchSpy.mockResolvedValueOnce(
      makeJsonResponse(
        {
          success: false,
          message: "Account locked",
          error: { code: "ACCOUNT_LOCKED", details: {} },
        },
        423,
      ),
    );

    const { POST } = await import("@/app/api/auth/login/route");
    const lockedResponse = await POST(
      new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          identifier: "owner@gym.local",
          password: "wrong",
          rememberMe: false,
        }),
      }),
    );
    const lockedJson = (await lockedResponse.json()) as {
      success: boolean;
      message: string;
      error: { code: string };
    };

    expect(lockedResponse.status).toBe(423);
    expect(lockedJson.success).toBe(false);
    expect(lockedJson.error.code).toBe("ACCOUNT_LOCKED");
    expect(lockedJson.message).toBe(en.auth.errors.ACCOUNT_LOCKED);

    fetchSpy.mockResolvedValueOnce(
      makeJsonResponse({
        success: true,
        data: {
          user: SAMPLE_USER,
          accessToken: "session-access",
          refreshToken: "session-refresh",
          expiresIn: 900,
        },
      }),
    );

    const sessionResponse = await POST(
      new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          identifier: "owner@gym.local",
          password: "Password123!",
          rememberMe: false,
        }),
      }),
    );

    expect(
      sessionResponse.cookies.get(AUTH_COOKIE_NAMES.accessToken)?.maxAge,
    ).toBeUndefined();
    expect(
      sessionResponse.cookies.get(AUTH_COOKIE_NAMES.refreshToken)?.maxAge,
    ).toBeUndefined();
  });

  it("rotates refresh tokens on /api/auth/me when access token is expired", async () => {
    fetchSpy
      .mockResolvedValueOnce(
        makeJsonResponse(
          {
            success: false,
            message: "Token expired",
            error: { code: "TOKEN_EXPIRED", details: {} },
          },
          401,
        ),
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          success: true,
          data: {
            accessToken: "jwt-access-2",
            refreshToken: "raw-refresh-2",
            expiresIn: 900,
          },
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          success: true,
          data: { user: SAMPLE_USER },
        }),
      );

    const { GET } = await import("@/app/api/auth/me/route");
    const request = new NextRequest("http://localhost:3000/api/auth/me", {
      headers: {
        cookie: `${AUTH_COOKIE_NAMES.accessToken}=expired-jwt; ${AUTH_COOKIE_NAMES.refreshToken}=raw-refresh-1; ${AUTH_COOKIE_NAMES.rememberMe}=1`,
      },
    });

    const response = await GET(request);
    const json = (await response.json()) as {
      success: boolean;
      data: { user: AuthUser };
    };

    expect(response.status).toBe(200);
    expect(json.data.user.id).toBe("1");
    expect(response.cookies.get(AUTH_COOKIE_NAMES.accessToken)?.value).toBe(
      "jwt-access-2",
    );
    expect(response.cookies.get(AUTH_COOKIE_NAMES.refreshToken)?.value).toBe(
      "raw-refresh-2",
    );
  });

  it("clears cookies without refreshing when session is revoked", async () => {
    fetchSpy.mockResolvedValueOnce(
      makeJsonResponse(
        {
          success: false,
          message: "Revoked",
          error: { code: "SESSION_REVOKED", details: {} },
        },
        401,
      ),
    );

    const { GET } = await import("@/app/api/auth/me/route");
    const request = new NextRequest("http://localhost:3000/api/auth/me", {
      headers: {
        cookie: `${AUTH_COOKIE_NAMES.accessToken}=revoked-jwt; ${AUTH_COOKIE_NAMES.refreshToken}=raw-refresh-1`,
      },
    });

    const response = await GET(request);
    expect(response.status).toBe(401);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(response.cookies.get(AUTH_COOKIE_NAMES.accessToken)?.value).toBe("");
    expect(response.cookies.get(AUTH_COOKIE_NAMES.accessToken)?.maxAge).toBe(0);
    expect(response.cookies.get(AUTH_COOKIE_NAMES.refreshToken)?.maxAge).toBe(
      0,
    );
  });

  it("clears cookies on /api/auth/logout even when backend logout fails", async () => {
    fetchSpy.mockRejectedValueOnce(new Error("Connection refused"));

    const { POST } = await import("@/app/api/auth/logout/route");
    const request = new NextRequest("http://localhost:3000/api/auth/logout", {
      method: "POST",
      headers: {
        cookie: `${AUTH_COOKIE_NAMES.accessToken}=jwt-1; ${AUTH_COOKIE_NAMES.refreshToken}=refresh-1`,
      },
    });

    const response = await POST(request);
    const json = (await response.json()) as {
      success: boolean;
      data: { loggedOut: boolean };
    };

    expect(response.status).toBe(200);
    expect(json).toEqual({ success: true, data: { loggedOut: true } });
    expect(response.cookies.get(AUTH_COOKIE_NAMES.accessToken)?.maxAge).toBe(0);
    expect(response.cookies.get(AUTH_COOKIE_NAMES.refreshToken)?.maxAge).toBe(
      0,
    );
    expect(response.cookies.get(AUTH_COOKIE_NAMES.rememberMe)?.maxAge).toBe(0);
  });

  it("rotates tokens on /api/proxy/[...path] after 401 and forwards payload", async () => {
    fetchSpy
      .mockResolvedValueOnce(
        makeJsonResponse(
          { success: false, error: { code: "TOKEN_EXPIRED" } },
          401,
        ),
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          success: true,
          data: {
            accessToken: "jwt-access-3",
            refreshToken: "raw-refresh-3",
            expiresIn: 900,
          },
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          success: true,
          data: { items: [] },
        }),
      );

    const { GET } = await import("@/app/api/proxy/[...path]/route");
    const request = new NextRequest(
      "http://localhost:3000/api/proxy/members?page=1",
      {
        headers: {
          cookie: `${AUTH_COOKIE_NAMES.accessToken}=expired; ${AUTH_COOKIE_NAMES.refreshToken}=raw-refresh-2`,
        },
      },
    );

    const response = await GET(request, {
      params: Promise.resolve({ path: ["members"] }),
    });

    expect(response.status).toBe(200);
    expect(response.cookies.get(AUTH_COOKIE_NAMES.accessToken)?.value).toBe(
      "jwt-access-3",
    );
    expect(response.cookies.get(AUTH_COOKIE_NAMES.refreshToken)?.value).toBe(
      "raw-refresh-3",
    );
  });

  it("redirects unauthenticated requests in requireAuthSession and returns session when valid", async () => {
    mockCookies.mockResolvedValue({
      get: () => undefined,
    });

    const { requireAuthSession } = await import("@/lib/auth/session");
    await expect(requireAuthSession("/login")).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    expect(mockRedirect).toHaveBeenCalledWith("/login");

    mockCookies.mockResolvedValue({
      get: (name: string) =>
        name === AUTH_COOKIE_NAMES.accessToken
          ? { value: "valid-jwt" }
          : undefined,
    });

    fetchSpy.mockResolvedValueOnce(
      makeJsonResponse({
        success: true,
        data: { user: SAMPLE_USER },
      }),
    );

    const session = await requireAuthSession("/login");
    expect(session.user.fullName).toBe("Abebe Bikila");
    expect(session.permissions).toEqual(["members.read", "members.write"]);
  });

  it("normalizes non-JSON 500 HTML backend responses in /api/proxy/[...path]", async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response("<html><body>Internal Error</body></html>", {
        status: 500,
        headers: { "content-type": "text/html" },
      }),
    );

    const { GET } = await import("@/app/api/proxy/[...path]/route");
    const request = new NextRequest(
      "http://localhost:3000/api/proxy/members?page=1",
      {
        headers: {
          cookie: `${AUTH_COOKIE_NAMES.accessToken}=valid-jwt`,
        },
      },
    );

    const response = await GET(request, {
      params: Promise.resolve({ path: ["members"] }),
    });
    const json = (await response.json()) as {
      success: boolean;
      message: string;
      error: { code: string };
    };

    expect(response.status).toBe(500);
    expect(json).toEqual({
      success: false,
      message: en.auth.errors.INTERNAL_ERROR,
      error: { code: "INTERNAL_ERROR" },
    });
  });
});
