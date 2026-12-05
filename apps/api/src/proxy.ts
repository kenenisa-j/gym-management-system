import { NextRequest, NextResponse } from "next/server";
import {
  getAllowedCorsOrigins,
  getSecurityHeaders,
  isOriginAllowed,
} from "@/lib/security/headers";

function applySecurityHeaders(
  response: NextResponse,
  request: NextRequest
): NextResponse {
  const isHttps =
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";
  for (const h of getSecurityHeaders(
    process.env.NODE_ENV === "production",
    isHttps
  )) {
    response.headers.set(h.key, h.value);
  }
  return response;
}

export function proxy(request: NextRequest) {
  const origin = request.headers.get("origin");
  const requestOrigin = request.nextUrl.origin;

  if (origin) {
    const allowlist = getAllowedCorsOrigins();
    const allowed = isOriginAllowed(origin, requestOrigin, allowlist);

    if (!allowed) {
      return applySecurityHeaders(
        NextResponse.json(
          {
            success: false,
            message: "Origin not allowed",
            error: { code: "CORS_FORBIDDEN", details: [] },
          },
          { status: 403 }
        ),
        request
      );
    }

    if (request.method === "OPTIONS") {
      const preflight = new NextResponse(null, { status: 204 });
      preflight.headers.set("Access-Control-Allow-Origin", origin);
      preflight.headers.set("Vary", "Origin");
      preflight.headers.set("Access-Control-Allow-Credentials", "true");
      preflight.headers.set(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, PATCH, DELETE, OPTIONS"
      );
      preflight.headers.set(
        "Access-Control-Allow-Headers",
        "Authorization, Content-Type, Accept-Language, Idempotency-Key"
      );
      return applySecurityHeaders(preflight, request);
    }

    const res = NextResponse.next();
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Vary", "Origin");
    res.headers.set("Access-Control-Allow-Credentials", "true");
    return applySecurityHeaders(res, request);
  }

  return applySecurityHeaders(NextResponse.next(), request);
}

export const config = {
  matcher: ["/api/:path*"],
};
