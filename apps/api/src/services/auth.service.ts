import { prisma } from "@/lib/prisma";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@/lib/errors/app-error";
import { hashPassword, verifyPassword } from "@/lib/security/password";
import {
  DEFAULT_AUTH_CODE_TTL_MINUTES,
  DEFAULT_REFRESH_TTL_DAYS,
  generateAuthCode,
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
  verifyAuthCodeHash,
} from "@/lib/security/tokens";
import { ClientMetadata } from "@/lib/http/request";
import { recordAuditLog } from "@/lib/audit/audit-log";
import {
  ActivationConfirmInput,
  AuthCodeRequestInput,
  ChangePasswordInput,
  LoginInput,
  normalizePhone,
  PasswordResetConfirmInput,
  RegisterInput,
} from "@/validators/auth";

const MAX_FAILED_LOGINS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const MAX_AUTH_CODE_ATTEMPTS = 5;

function refreshExpiryDate(): Date {
  return new Date(Date.now() + DEFAULT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);
}

async function findUserByIdentifier(identifier: string) {
  const trimmed = identifier.trim();
  if (trimmed.includes("@")) {
    return prisma.users.findFirst({
      where: { email: { equals: trimmed.toLowerCase(), mode: "insensitive" } },
      include: {
        roles: {
          include: {
            role_permissions: {
              include: { permissions: true },
            },
          },
        },
        members_members_user_idTousers: {
          select: { id: true, membership_code: true },
        },
      },
    });
  }

  const normalized = normalizePhone(trimmed);
  return prisma.users.findUnique({
    where: { phone: normalized },
    include: {
      roles: {
        include: {
          role_permissions: {
            include: { permissions: true },
          },
        },
      },
      members_members_user_idTousers: {
        select: { id: true, membership_code: true },
      },
    },
  });
}

function sanitizeUser(user: {
  id: bigint;
  full_name: string;
  phone: string;
  email: string | null;
  photo_url: string | null;
  preferred_language: string;
  status: string;
  activated_at: Date | null;
  last_login_at: Date | null;
  created_at: Date;
  roles: {
    code: string;
    name: string;
    role_permissions?: Array<{ permissions: { code: string } }>;
  };
  members_members_user_idTousers?: { id: bigint; membership_code: string } | null;
}) {
  const permissions =
    user.roles.role_permissions?.map((rp) => rp.permissions.code) ?? [];
  return {
    id: user.id.toString(),
    fullName: user.full_name,
    phone: user.phone,
    email: user.email,
    photoUrl: user.photo_url,
    preferredLanguage: user.preferred_language,
    status: user.status,
    activatedAt: user.activated_at,
    lastLoginAt: user.last_login_at,
    createdAt: user.created_at,
    role: {
      code: user.roles.code,
      name: user.roles.name,
    },
    permissions,
    member: user.members_members_user_idTousers
      ? {
          id: user.members_members_user_idTousers.id.toString(),
          membershipCode: user.members_members_user_idTousers.membership_code,
        }
      : null,
  };
}

export async function registerMember(
  input: RegisterInput,
  meta: ClientMetadata
) {
  if (input.dateOfBirth) {
    const dob = new Date(`${input.dateOfBirth}T00:00:00Z`);
    if (Number.isNaN(dob.getTime()) || dob >= new Date()) {
      throw new ValidationError("Date of birth must be in the past");
    }
  }

  const existingPhone = await prisma.users.findUnique({
    where: { phone: input.phone },
    select: { id: true },
  });
  if (existingPhone) {
    throw new ConflictError("An account with this phone or email already exists");
  }

  if (input.email) {
    const existingEmail = await prisma.users.findFirst({
      where: { email: { equals: input.email, mode: "insensitive" } },
      select: { id: true },
    });
    if (existingEmail) {
      throw new ConflictError("An account with this phone or email already exists");
    }
  }

  const memberRole = await prisma.roles.findUnique({
    where: { code: "member" },
    select: { id: true, code: true, name: true },
  });
  if (!memberRole) {
    throw new Error("Default 'member' role is missing in database");
  }

  const passwordHash = await hashPassword(input.password);
  const refresh = generateRefreshToken();
  const refreshExpiresAt = refreshExpiryDate();
  const now = new Date();

  const createdResult = await prisma.$transaction(async (tx) => {
    const user = await tx.users.create({
      data: {
        role_id: memberRole.id,
        full_name: input.fullName,
        phone: input.phone,
        email: input.email ?? null,
        preferred_language: input.preferredLanguage,
        password_hash: passwordHash,
        status: "active",
        activated_at: now,
        last_login_at: now,
      },
    });

    const member = await tx.members.create({
      data: {
        user_id: user.id,
        gender: input.gender ?? null,
        date_of_birth: input.dateOfBirth
          ? new Date(`${input.dateOfBirth}T00:00:00Z`)
          : null,
        address: input.address ?? null,
        emergency_contact_name: input.emergencyContactName ?? null,
        emergency_contact_phone: input.emergencyContactPhone ?? null,
        created_by: user.id,
      },
      select: { id: true, membership_code: true },
    });

    const session = await tx.refresh_tokens.create({
      data: {
        user_id: user.id,
        token_hash: refresh.hash,
        device_info: input.deviceInfo ?? meta.userAgent ?? null,
        expires_at: refreshExpiresAt,
      },
      select: { id: true },
    });

    await recordAuditLog(tx, {
      actorId: user.id,
      action: "auth.register",
      entityType: "user",
      entityId: user.id.toString(),
      afterData: {
        role: memberRole.code,
        memberId: member.id.toString(),
        membershipCode: member.membership_code,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { user, member, sessionId: session.id.toString() };
  });

  const access = signAccessToken(
    createdResult.user.id.toString(),
    memberRole.code,
    { sessionId: createdResult.sessionId }
  );

  return {
    user: sanitizeUser({
      ...createdResult.user,
      roles: { code: memberRole.code, name: memberRole.name, role_permissions: [] },
      members_members_user_idTousers: createdResult.member,
    }),
    accessToken: access.token,
    refreshToken: refresh.raw,
    expiresIn: access.expiresIn,
    refreshExpiresAt,
  };
}

// Precomputed dummy scrypt hash used for constant-time login failure when user/hash is absent
const DUMMY_PASSWORD_HASH =
  "scrypt$16384$8$1$00000000000000000000000000000000$00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000";

export async function loginUser(input: LoginInput, meta: ClientMetadata) {
  const user = await findUserByIdentifier(input.identifier);
  if (!user) {
    await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
    throw new UnauthorizedError("Invalid credentials", "INVALID_CREDENTIALS");
  }

  const now = new Date();
  if (user.locked_until && user.locked_until > now) {
    throw new AppError(
      "Account is temporarily locked due to too many failed login attempts. Please try again later.",
      423,
      "ACCOUNT_LOCKED",
      { lockedUntil: user.locked_until.toISOString() }
    );
  }

  if (!user.activated_at || !user.password_hash) {
    await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
    throw new UnauthorizedError("Invalid credentials", "INVALID_CREDENTIALS");
  }

  const valid = await verifyPassword(input.password, user.password_hash);
  if (!valid) {
    const nextFailedCount = user.failed_login_count + 1;
    const shouldLock = nextFailedCount >= MAX_FAILED_LOGINS;
    const lockedUntil = shouldLock
      ? new Date(now.getTime() + LOCK_DURATION_MS)
      : null;

    await prisma.users.update({
      where: { id: user.id },
      data: {
        failed_login_count: nextFailedCount,
        locked_until: lockedUntil,
      },
    });

    if (shouldLock) {
      await recordAuditLog(prisma, {
        actorId: user.id,
        action: "auth.account_locked",
        entityType: "user",
        entityId: user.id.toString(),
        afterData: { failedLoginCount: nextFailedCount, lockedUntil },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    }

    throw new UnauthorizedError("Invalid credentials", "INVALID_CREDENTIALS");
  }

  if (user.status !== "active") {
    throw new ForbiddenError("Your account has been disabled");
  }

  const refresh = generateRefreshToken();
  const refreshExpiresAt = refreshExpiryDate();

  const loginSession = await prisma.$transaction(async (tx) => {
    await tx.users.update({
      where: { id: user.id },
      data: {
        failed_login_count: 0,
        locked_until: null,
        last_login_at: now,
      },
    });

    const session = await tx.refresh_tokens.create({
      data: {
        user_id: user.id,
        token_hash: refresh.hash,
        device_info: input.deviceInfo ?? meta.userAgent ?? null,
        expires_at: refreshExpiresAt,
      },
      select: { id: true },
    });

    await recordAuditLog(tx, {
      actorId: user.id,
      action: "auth.login",
      entityType: "user",
      entityId: user.id.toString(),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return session;
  });

  const access = signAccessToken(user.id.toString(), user.roles.code, {
    sessionId: loginSession.id.toString(),
  });

  return {
    user: sanitizeUser({
      ...user,
      last_login_at: now,
    }),
    accessToken: access.token,
    refreshToken: refresh.raw,
    expiresIn: access.expiresIn,
    refreshExpiresAt,
  };
}

export async function refreshSession(
  rawRefreshToken: string,
  deviceInfo: string | null | undefined,
  meta: ClientMetadata
) {
  const tokenHash = hashRefreshToken(rawRefreshToken);
  const existing = await prisma.refresh_tokens.findUnique({
    where: { token_hash: tokenHash },
    include: {
      users: {
        include: {
          roles: { select: { code: true } },
        },
      },
    },
  });

  if (!existing) {
    throw new UnauthorizedError("Invalid refresh token", "INVALID_TOKEN");
  }

  const now = new Date();

  // Reuse detection: a previously revoked token was presented again
  if (existing.revoked_at !== null) {
    await prisma.$transaction(async (tx) => {
      await tx.refresh_tokens.updateMany({
        where: { user_id: existing.user_id, revoked_at: null },
        data: { revoked_at: now },
      });
      await recordAuditLog(tx, {
        actorId: existing.user_id,
        action: "auth.refresh_reuse_detected",
        entityType: "refresh_token",
        entityId: existing.id.toString(),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    });

    throw new UnauthorizedError(
      "Refresh token reuse detected. All sessions have been revoked.",
      "TOKEN_REUSE_DETECTED"
    );
  }

  if (existing.expires_at <= now) {
    await prisma.refresh_tokens.update({
      where: { id: existing.id },
      data: { revoked_at: now },
    });
    throw new UnauthorizedError("Refresh token has expired", "TOKEN_EXPIRED");
  }

  if (existing.users.status !== "active") {
    await prisma.refresh_tokens.update({
      where: { id: existing.id },
      data: { revoked_at: now },
    });
    throw new ForbiddenError("Your account has been disabled");
  }

  const nextRefresh = generateRefreshToken();
  const nextExpiresAt = refreshExpiryDate();

  const rotationResult = await prisma.$transaction(async (tx) => {
    const revoked = await tx.refresh_tokens.updateMany({
      where: { id: existing.id, revoked_at: null },
      data: { revoked_at: now },
    });

    if (revoked.count === 0) {
      await tx.refresh_tokens.updateMany({
        where: { user_id: existing.user_id, revoked_at: null },
        data: { revoked_at: now },
      });
      await recordAuditLog(tx, {
        actorId: existing.user_id,
        action: "auth.refresh_reuse_detected",
        entityType: "refresh_token",
        entityId: existing.id.toString(),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      return { reuseDetected: true as const };
    }

    const nextSession = await tx.refresh_tokens.create({
      data: {
        user_id: existing.user_id,
        token_hash: nextRefresh.hash,
        device_info: deviceInfo ?? existing.device_info ?? meta.userAgent ?? null,
        expires_at: nextExpiresAt,
      },
      select: { id: true },
    });
    return {
      reuseDetected: false as const,
      sessionId: nextSession.id.toString(),
    };
  });

  if (rotationResult.reuseDetected) {
    throw new UnauthorizedError(
      "Refresh token reuse detected. All sessions have been revoked.",
      "TOKEN_REUSE_DETECTED"
    );
  }

  const access = signAccessToken(
    existing.user_id.toString(),
    existing.users.roles.code,
    { sessionId: rotationResult.sessionId }
  );

  return {
    accessToken: access.token,
    refreshToken: nextRefresh.raw,
    expiresIn: access.expiresIn,
    refreshExpiresAt: nextExpiresAt,
  };
}

export async function logoutSession(
  rawRefreshToken: string | null,
  meta: ClientMetadata
): Promise<void> {
  if (!rawRefreshToken) return;

  const tokenHash = hashRefreshToken(rawRefreshToken);
  const existing = await prisma.refresh_tokens.findUnique({
    where: { token_hash: tokenHash },
    select: { id: true, user_id: true, revoked_at: true },
  });

  if (!existing || existing.revoked_at !== null) {
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.refresh_tokens.update({
      where: { id: existing.id },
      data: { revoked_at: new Date() },
    });
    await recordAuditLog(tx, {
      actorId: existing.user_id,
      action: "auth.logout",
      entityType: "refresh_token",
      entityId: existing.id.toString(),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  });
}

export async function logoutAllSessions(
  userId: bigint,
  meta: ClientMetadata
): Promise<{ revokedCount: number }> {
  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.refresh_tokens.updateMany({
      where: { user_id: userId, revoked_at: null },
      data: { revoked_at: now },
    });
    await recordAuditLog(tx, {
      actorId: userId,
      action: "auth.logout_all",
      entityType: "user",
      entityId: userId.toString(),
      afterData: { revokedCount: updated.count },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return updated;
  });

  return { revokedCount: result.count };
}

export async function listActiveSessions(userId: bigint) {
  const sessions = await prisma.refresh_tokens.findMany({
    where: {
      user_id: userId,
      revoked_at: null,
      expires_at: { gt: new Date() },
    },
    orderBy: { created_at: "desc" },
    select: {
      id: true,
      device_info: true,
      created_at: true,
      expires_at: true,
    },
  });

  return sessions.map((s) => ({
    id: s.id.toString(),
    deviceInfo: s.device_info,
    createdAt: s.created_at,
    expiresAt: s.expires_at,
  }));
}

export async function revokeSessionById(
  userId: bigint,
  sessionId: bigint,
  meta: ClientMetadata
): Promise<void> {
  const session = await prisma.refresh_tokens.findFirst({
    where: { id: sessionId, user_id: userId },
    select: { id: true, revoked_at: true },
  });

  if (!session) {
    throw new NotFoundError("Session not found");
  }

  if (session.revoked_at !== null) {
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.refresh_tokens.update({
      where: { id: session.id },
      data: { revoked_at: new Date() },
    });
    await recordAuditLog(tx, {
      actorId: userId,
      action: "auth.session_revoked",
      entityType: "refresh_token",
      entityId: session.id.toString(),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  });
}

export async function requestAuthCode(
  input: AuthCodeRequestInput,
  purpose: "activation" | "password_reset",
  meta: ClientMetadata
): Promise<{ sent: boolean; debugCode?: string }> {
  const user = await findUserByIdentifier(input.identifier);
  // Avoid account enumeration
  if (!user || user.status !== "active") {
    return { sent: true };
  }

  if (purpose === "activation" && user.activated_at !== null) {
    return { sent: true };
  }

  if (purpose === "password_reset" && user.activated_at === null) {
    return { sent: true };
  }

  if (input.channel === "email" && !user.email) {
    return { sent: true };
  }

  const { code, hash } = generateAuthCode();
  const expiresAt = new Date(
    Date.now() + DEFAULT_AUTH_CODE_TTL_MINUTES * 60 * 1000
  );

  await prisma.$transaction(async (tx) => {
    // Invalidate previous unconsumed codes for the same purpose
    await tx.auth_codes.updateMany({
      where: {
        user_id: user.id,
        purpose,
        consumed_at: null,
      },
      data: { consumed_at: new Date() },
    });

    await tx.auth_codes.create({
      data: {
        user_id: user.id,
        purpose,
        channel: input.channel,
        code_hash: hash,
        expires_at: expiresAt,
      },
    });

    await recordAuditLog(tx, {
      actorId: user.id,
      action: `auth.${purpose}_requested`,
      entityType: "user",
      entityId: user.id.toString(),
      afterData: { channel: input.channel },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  });

  // In non-production, return debugCode only if explicitly enabled for local testing
  const exposeDebugCode =
    process.env.NODE_ENV !== "production" &&
    process.env.AUTH_EXPOSE_DEBUG_CODES === "true";

  return exposeDebugCode ? { sent: true, debugCode: code } : { sent: true };
}

async function verifyAndConsumeAuthCode(
  userId: bigint,
  purpose: "activation" | "password_reset",
  code: string
) {
  const latest = await prisma.auth_codes.findFirst({
    where: {
      user_id: userId,
      purpose,
      consumed_at: null,
    },
    orderBy: { created_at: "desc" },
  });

  const now = new Date();
  if (!latest || latest.expires_at <= now) {
    throw new UnauthorizedError(
      "Verification code is invalid or has expired",
      "INVALID_AUTH_CODE"
    );
  }

  if (latest.attempts >= MAX_AUTH_CODE_ATTEMPTS) {
    throw new AppError(
      "Too many invalid verification attempts. Request a new code.",
      429,
      "AUTH_CODE_LOCKED"
    );
  }

  if (!verifyAuthCodeHash(code, latest.code_hash)) {
    await prisma.auth_codes.update({
      where: { id: latest.id },
      data: { attempts: latest.attempts + 1 },
    });
    throw new UnauthorizedError(
      "Verification code is invalid or has expired",
      "INVALID_AUTH_CODE"
    );
  }

  return latest;
}

export async function confirmActivation(
  input: ActivationConfirmInput,
  meta: ClientMetadata
) {
  const user = await findUserByIdentifier(input.identifier);
  if (!user || user.status !== "active" || user.activated_at !== null) {
    throw new UnauthorizedError(
      "Verification code is invalid or account is already activated",
      "INVALID_AUTH_CODE"
    );
  }

  const codeRow = await verifyAndConsumeAuthCode(
    user.id,
    "activation",
    input.code
  );
  const passwordHash = await hashPassword(input.password);
  const refresh = generateRefreshToken();
  const refreshExpiresAt = refreshExpiryDate();
  const now = new Date();

  const activatedSession = await prisma.$transaction(async (tx) => {
    await tx.auth_codes.update({
      where: { id: codeRow.id },
      data: { consumed_at: now },
    });

    await tx.users.update({
      where: { id: user.id },
      data: {
        password_hash: passwordHash,
        activated_at: now,
        last_login_at: now,
        failed_login_count: 0,
        locked_until: null,
      },
    });

    const session = await tx.refresh_tokens.create({
      data: {
        user_id: user.id,
        token_hash: refresh.hash,
        device_info: input.deviceInfo ?? meta.userAgent ?? null,
        expires_at: refreshExpiresAt,
      },
      select: { id: true },
    });

    await recordAuditLog(tx, {
      actorId: user.id,
      action: "auth.activated",
      entityType: "user",
      entityId: user.id.toString(),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return session;
  });

  const access = signAccessToken(user.id.toString(), user.roles.code, {
    sessionId: activatedSession.id.toString(),
  });

  return {
    user: sanitizeUser({
      ...user,
      activated_at: now,
      last_login_at: now,
    }),
    accessToken: access.token,
    refreshToken: refresh.raw,
    expiresIn: access.expiresIn,
    refreshExpiresAt,
  };
}

export async function confirmPasswordReset(
  input: PasswordResetConfirmInput,
  meta: ClientMetadata
): Promise<void> {
  const user = await findUserByIdentifier(input.identifier);
  if (!user || user.status !== "active" || user.activated_at === null) {
    throw new UnauthorizedError(
      "Verification code is invalid or has expired",
      "INVALID_AUTH_CODE"
    );
  }

  const codeRow = await verifyAndConsumeAuthCode(
    user.id,
    "password_reset",
    input.code
  );
  const passwordHash = await hashPassword(input.newPassword);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.auth_codes.update({
      where: { id: codeRow.id },
      data: { consumed_at: now },
    });

    await tx.users.update({
      where: { id: user.id },
      data: {
        password_hash: passwordHash,
        failed_login_count: 0,
        locked_until: null,
      },
    });

    // Revoke all active refresh tokens on password reset
    await tx.refresh_tokens.updateMany({
      where: { user_id: user.id, revoked_at: null },
      data: { revoked_at: now },
    });

    await recordAuditLog(tx, {
      actorId: user.id,
      action: "auth.password_reset",
      entityType: "user",
      entityId: user.id.toString(),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  });
}

export async function changePassword(
  userId: bigint,
  input: ChangePasswordInput,
  meta: ClientMetadata
): Promise<void> {
  const user = await prisma.users.findUnique({
    where: { id: userId },
    select: { id: true, password_hash: true, status: true },
  });

  if (!user || user.status !== "active" || !user.password_hash) {
    throw new UnauthorizedError("Account is not eligible for password change");
  }

  const valid = await verifyPassword(input.currentPassword, user.password_hash);
  if (!valid) {
    throw new UnauthorizedError(
      "Current password is incorrect",
      "INVALID_CREDENTIALS"
    );
  }

  const nextHash = await hashPassword(input.newPassword);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.users.update({
      where: { id: user.id },
      data: { password_hash: nextHash },
    });

    if (input.revokeOtherSessions) {
      await tx.refresh_tokens.updateMany({
        where: { user_id: user.id, revoked_at: null },
        data: { revoked_at: now },
      });
    }

    await recordAuditLog(tx, {
      actorId: user.id,
      action: "auth.password_changed",
      entityType: "user",
      entityId: user.id.toString(),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  });
}

export async function getAuthenticatedProfile(userId: bigint) {
  const user = await prisma.users.findUnique({
    where: { id: userId },
    include: {
      roles: {
        include: {
          role_permissions: {
            include: { permissions: true },
          },
        },
      },
      members_members_user_idTousers: {
        select: { id: true, membership_code: true },
      },
    },
  });

  if (!user) {
    throw new NotFoundError("User not found");
  }

  return sanitizeUser(user);
}
