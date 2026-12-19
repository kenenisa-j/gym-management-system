import { NextRequest, NextResponse } from "next/server";
import { apiFetchRaw } from "@/lib/api/client";
import { ApiClientError, createApiErrorFromEnvelope } from "@/lib/api/errors";
import type { BackendRefreshResponseData } from "@/lib/api/types";
import {
  clearSessionCookies,
  readSessionTokens,
  setSessionCookies,
} from "@/lib/auth/cookies";
import { refreshWithBackend } from "@/lib/auth/session";
import { en } from "@/messages/en";

type ProxyContext = {
  params: Promise<{ path: string[] }>;
};

const BLOCKED_PROXY_PREFIXES = ["auth/login", "auth/refresh", "auth/logout", "internal/"];

async function handleProxyRequest(
  request: NextRequest,
  context: ProxyContext,
): Promise<NextResponse> {
  const { path } = await context.params;
  const joinedPath = path.join("/");

  if (
    path.length === 0 ||
    path.some((segment) => segment === ".." || segment === ".") ||
    BLOCKED_PROXY_PREFIXES.some((prefix) => joinedPath.startsWith(prefix))
  ) {
    return NextResponse.json(
      {
        success: false,
        message: en.auth.errors.FORBIDDEN,
        error: { code: "FORBIDDEN" },
      },
      { status: 403 },
    );
  }

  const tokens = readSessionTokens(request.cookies);
  if (!tokens.accessToken && !tokens.refreshToken) {
    return NextResponse.json(
      {
        success: false,
        message: en.auth.errors.MISSING_TOKEN,
        error: { code: "MISSING_TOKEN" },
      },
      { status: 401 },
    );
  }

  const query = request.nextUrl.search;
  const targetPath = `/${joinedPath}${query}`;

  const forwardedHeaders = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) {
    forwardedHeaders.set("content-type", contentType);
  }
  const accept = request.headers.get("accept");
  if (accept) {
    forwardedHeaders.set("accept", accept);
  }
  const acceptLanguage = request.headers.get("accept-language");
  if (acceptLanguage) {
    forwardedHeaders.set("accept-language", acceptLanguage);
  }
  const idempotencyKey = request.headers.get("idempotency-key");
  if (idempotencyKey) {
    forwardedHeaders.set("idempotency-key", idempotencyKey);
  }

  const method = request.method as "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  const bodyBuffer =
    method === "GET" ? undefined : await request.arrayBuffer();

  let activeAccessToken = tokens.accessToken;
  let rotatedTokens: BackendRefreshResponseData | null = null;
  let backendResponse: Response | null = null;

  try {
    if (activeAccessToken) {
      backendResponse = await apiFetchRaw(targetPath, {
        method,
        headers: forwardedHeaders,
        body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
        accessToken: activeAccessToken,
      });
    }

    if ((!backendResponse || backendResponse.status === 401) && tokens.refreshToken) {
      rotatedTokens = await refreshWithBackend(tokens.refreshToken);
      activeAccessToken = rotatedTokens.accessToken;
      backendResponse = await apiFetchRaw(targetPath, {
        method,
        headers: forwardedHeaders,
        body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
        accessToken: activeAccessToken,
      });
    }
  } catch (error) {
    const isAuthRejection =
      error instanceof ApiClientError &&
      (error.status === 401 || error.status === 403);
    const status = error instanceof ApiClientError ? error.status : 503;
    const code = error instanceof ApiClientError ? error.code : "NETWORK_ERROR";
    const message =
      error instanceof ApiClientError
        ? error.message
        : en.auth.errors.NETWORK_ERROR;

    const errorResponse = NextResponse.json(
      {
        success: false,
        message,
        error: { code },
      },
      { status },
    );

    if (isAuthRejection) {
      clearSessionCookies(errorResponse);
    }
    return errorResponse;
  }

  if (!backendResponse) {
    const unauthorized = NextResponse.json(
      {
        success: false,
        message: en.auth.errors.UNAUTHORIZED,
        error: { code: "UNAUTHORIZED" },
      },
      { status: 401 },
    );
    clearSessionCookies(unauthorized);
    return unauthorized;
  }

  const backendContentType = backendResponse.headers.get("content-type") ?? "";
  if (!backendResponse.ok && !backendContentType.includes("application/json")) {
    const normalized = createApiErrorFromEnvelope(backendResponse.status, null);
    const errorResponse = NextResponse.json(
      {
        success: false,
        message: normalized.message,
        error: { code: normalized.code },
      },
      { status: normalized.status },
    );
    if (rotatedTokens) {
      setSessionCookies(errorResponse, {
        accessToken: rotatedTokens.accessToken,
        refreshToken: rotatedTokens.refreshToken,
        expiresIn: rotatedTokens.expiresIn,
        rememberMe: tokens.rememberMe,
      });
    } else if (backendResponse.status === 401) {
      clearSessionCookies(errorResponse);
    }
    return errorResponse;
  }

  const responseBody = await backendResponse.arrayBuffer();
  const responseHeaders = new Headers();
  if (backendContentType) {
    responseHeaders.set("content-type", backendContentType);
  }
  const contentDisposition = backendResponse.headers.get("content-disposition");
  if (contentDisposition) {
    responseHeaders.set("content-disposition", contentDisposition);
  }

  const proxyResponse = new NextResponse(responseBody, {
    status: backendResponse.status,
    headers: responseHeaders,
  });

  if (rotatedTokens) {
    setSessionCookies(proxyResponse, {
      accessToken: rotatedTokens.accessToken,
      refreshToken: rotatedTokens.refreshToken,
      expiresIn: rotatedTokens.expiresIn,
      rememberMe: tokens.rememberMe,
    });
  } else if (backendResponse.status === 401) {
    clearSessionCookies(proxyResponse);
  }

  return proxyResponse;
}

export async function GET(request: NextRequest, context: ProxyContext) {
  return handleProxyRequest(request, context);
}

export async function POST(request: NextRequest, context: ProxyContext) {
  return handleProxyRequest(request, context);
}

export async function PUT(request: NextRequest, context: ProxyContext) {
  return handleProxyRequest(request, context);
}

export async function PATCH(request: NextRequest, context: ProxyContext) {
  return handleProxyRequest(request, context);
}

export async function DELETE(request: NextRequest, context: ProxyContext) {
  return handleProxyRequest(request, context);
}
