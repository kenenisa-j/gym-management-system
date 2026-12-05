import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors/app-error";
import { verifyAccessToken } from "@/lib/security/tokens";

export interface AuthContext {
  userId: bigint;
  role: string;
  permissions: Set<string>;
  fullName: string;
  preferredLanguage: string;
}

export function extractBearerToken(request: NextRequest): string {
  const header = request.headers.get("authorization");
  if (!header) {
    throw new UnauthorizedError("Missing Authorization header");
  }
  const [scheme, token] = header.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) {
    throw new UnauthorizedError("Invalid Authorization header format");
  }
  return token.trim();
}

export async function requireAuth(request: NextRequest): Promise<AuthContext> {
  const token = extractBearerToken(request);
  const payload = verifyAccessToken(token);

  let userId: bigint;
  try {
    userId = BigInt(payload.sub);
  } catch {
    throw new UnauthorizedError("Invalid access token subject", "INVALID_TOKEN");
  }

  const user = await prisma.users.findUnique({
    where: { id: userId },
    select: {
      id: true,
      full_name: true,
      preferred_language: true,
      status: true,
      activated_at: true,
      roles: {
        select: {
          code: true,
          role_permissions: {
            select: {
              permissions: {
                select: {
                  code: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!user) {
    throw new UnauthorizedError("User account no longer exists");
  }

  if (user.status !== "active") {
    throw new ForbiddenError("Your account has been disabled");
  }

  if (!user.activated_at) {
    throw new UnauthorizedError("Account is not activated");
  }

  if (!payload.sid) {
    throw new UnauthorizedError(
      "Access token is missing session binding",
      "INVALID_TOKEN"
    );
  }

  let sessionId: bigint;
  try {
    sessionId = BigInt(payload.sid);
  } catch {
    throw new UnauthorizedError(
      "Invalid access token session",
      "INVALID_TOKEN"
    );
  }

  const activeSession = await prisma.refresh_tokens.findFirst({
    where: {
      id: sessionId,
      user_id: user.id,
      revoked_at: null,
      expires_at: { gt: new Date() },
    },
    select: { id: true },
  });

  if (!activeSession) {
    throw new UnauthorizedError(
      "Session has been revoked or expired. Please log in again.",
      "SESSION_REVOKED"
    );
  }

  const permissions = new Set(
    user.roles.role_permissions.map((rp) => rp.permissions.code)
  );

  return {
    userId: user.id,
    role: user.roles.code,
    permissions,
    fullName: user.full_name,
    preferredLanguage: user.preferred_language,
  };
}

export async function requirePermission(
  request: NextRequest,
  required: string | string[]
): Promise<AuthContext> {
  const auth = await requireAuth(request);
  const codes = Array.isArray(required) ? required : [required];

  const hasAll = codes.every((code) => auth.permissions.has(code));
  if (!hasAll) {
    throw new ForbiddenError(
      "You do not have the required permission to perform this action"
    );
  }

  return auth;
}

export async function requireAnyPermission(
  request: NextRequest,
  required: string[]
): Promise<AuthContext> {
  const auth = await requireAuth(request);
  const hasAny = required.some((code) => auth.permissions.has(code));
  if (!hasAny) {
    throw new ForbiddenError(
      "You do not have the required permission to perform this action"
    );
  }
  return auth;
}

export async function requireRole(
  request: NextRequest,
  allowedRoles: string[]
): Promise<AuthContext> {
  const auth = await requireAuth(request);
  if (!allowedRoles.includes(auth.role)) {
    throw new ForbiddenError(
      "Your role does not have access to this resource"
    );
  }
  return auth;
}
