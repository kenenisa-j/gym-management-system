import { describe, it, expect, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  changePassword,
  confirmPasswordReset,
  loginUser,
  logoutAllSessions,
  logoutSession,
  refreshSession,
  registerMember,
  requestAuthCode,
  revokeSessionById,
} from "@/services/auth.service";
import { signAccessToken, verifyAccessToken } from "@/lib/security/tokens";
import { requireAuth, requirePermission, requireRole } from "@/lib/auth/guards";
import { registerSchema } from "@/validators/auth";

const testPhone = `+251999${Math.floor(100000 + Math.random() * 899999)}`;
const testPhoneB = `+251998${Math.floor(100000 + Math.random() * 899999)}`;
const testPhoneLockout = `+251997${Math.floor(100000 + Math.random() * 899999)}`;
const testEmail = `auth-test-${Date.now()}@example.com`;
const testEmailLockout = `auth-lockout-${Date.now()}@example.com`;
let createdUserId: bigint | null = null;
let createdUserBId: bigint | null = null;
let createdLockoutUserId: bigint | null = null;
const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };

function mockAuthRequest(token: string) {
  return new NextRequest("http://localhost:3000/api/v1/auth/me", {
    headers: { authorization: `Bearer ${token}` },
  });
}

afterAll(async () => {
  for (const uid of [createdLockoutUserId, createdUserBId, createdUserId]) {
    if (!uid) continue;
    try {
      await prisma.refresh_tokens.deleteMany({ where: { user_id: uid } });
      await prisma.auth_codes.deleteMany({ where: { user_id: uid } });
      await prisma.members.deleteMany({ where: { user_id: uid } });
      await prisma.users.deleteMany({ where: { id: uid } });
    } catch {
      // audit_logs is append-only and may retain FK reference in test DB
    }
  }
  await prisma.$disconnect();
});

describe("Auth integration (PostgreSQL)", () => {
  it("registers a member, prevents privilege escalation, and rejects duplicates", async () => {
    const input = registerSchema.parse({
      fullName: "Test Member",
      phone: testPhone,
      email: testEmail,
      password: "SecurePassword123!",
    });

    const res = await registerMember(input, meta);
    createdUserId = BigInt(res.user.id);

    expect(res.user.role.code).toBe("member");
    expect(res.user.member?.membershipCode.startsWith("GYM-")).toBe(true);
    expect(res.accessToken).toBeTruthy();
    expect(res.refreshToken).toBeTruthy();

    await expect(registerMember(input, meta)).rejects.toThrow(/already exists/i);
  });

  it("enforces RBAC guards (member cannot access staff permissions)", async () => {
    const loginRes = await loginUser(
      { identifier: testPhone, password: "SecurePassword123!" },
      meta
    );

    const req = mockAuthRequest(loginRes.accessToken);
    const auth = await requireAuth(req);
    expect(auth.role).toBe("member");

    await expect(requirePermission(req, "members.write")).rejects.toThrow(
      /permission/i
    );
    await expect(requireRole(req, ["owner", "admin"])).rejects.toThrow(/role/i);
  });

  it("rotates refresh tokens and revokes all sessions on reuse", async () => {
    const loginRes = await loginUser(
      { identifier: testEmail, password: "SecurePassword123!" },
      meta
    );

    const rotated = await refreshSession(loginRes.refreshToken, "vitest", meta);
    expect(rotated.refreshToken).not.toBe(loginRes.refreshToken);

    // Reusing old refresh token must fail and revoke all active sessions
    await expect(
      refreshSession(loginRes.refreshToken, "vitest", meta)
    ).rejects.toThrow(/reuse detected/i);

    // The rotated token must also now be revoked
    await expect(
      refreshSession(rotated.refreshToken, "vitest", meta)
    ).rejects.toThrow(/reuse detected/i);

    // Unexpired access token must now be rejected by requireAuth because all sessions were revoked
    await expect(requireAuth(mockAuthRequest(rotated.accessToken))).rejects.toThrow(
      /revoked/i
    );
  });

  it("handles logout and logoutAllSessions immediately", async () => {
    const loginRes = await loginUser(
      { identifier: testPhone, password: "SecurePassword123!" },
      meta
    );

    await logoutSession(loginRes.refreshToken, meta);
    await expect(
      refreshSession(loginRes.refreshToken, "vitest", meta)
    ).rejects.toThrow(/reuse detected|revoked/i);

    const loginRes2 = await loginUser(
      { identifier: testPhone, password: "SecurePassword123!" },
      meta
    );
    await logoutAllSessions(BigInt(loginRes2.user.id), meta);
    await expect(
      requireAuth(mockAuthRequest(loginRes2.accessToken))
    ).rejects.toThrow(/revoked/i);
  });

  it("supports password change and password reset via auth_codes", async () => {
    await changePassword(
      createdUserId!,
      {
        currentPassword: "SecurePassword123!",
        newPassword: "UpdatedPassword123!",
        revokeOtherSessions: true,
      },
      meta
    );

    const prevExpose = process.env.AUTH_EXPOSE_DEBUG_CODES;
    process.env.AUTH_EXPOSE_DEBUG_CODES = "true";
    try {
      const codeRes = await requestAuthCode(
        { identifier: testPhone, channel: "sms" },
        "password_reset",
        meta
      );
      expect(codeRes.debugCode).toMatch(/^\d{6}$/);

      await confirmPasswordReset(
        {
          identifier: testPhone,
          code: codeRes.debugCode!,
          newPassword: "FinalPassword123!",
        },
        meta
      );
    } finally {
      process.env.AUTH_EXPOSE_DEBUG_CODES = prevExpose;
    }

    const loginRes = await loginUser(
      { identifier: testPhone, password: "FinalPassword123!" },
      meta
    );
    expect(loginRes.accessToken).toBeTruthy();
  });

  it("binds access tokens to their exact session and isolates single-session revocation", async () => {
    const sessionA = await loginUser(
      { identifier: testPhone, password: "FinalPassword123!", deviceInfo: "Device A" },
      meta
    );
    const sessionB = await loginUser(
      { identifier: testPhone, password: "FinalPassword123!", deviceInfo: "Device B" },
      meta
    );

    const payloadA = verifyAccessToken(sessionA.accessToken);
    const payloadB = verifyAccessToken(sessionB.accessToken);
    expect(payloadA.sid).toBeTruthy();
    expect(payloadB.sid).toBeTruthy();
    expect(payloadA.sid).not.toBe(payloadB.sid);

    // Both sessions initially valid
    await expect(requireAuth(mockAuthRequest(sessionA.accessToken))).resolves.toMatchObject({
      userId: createdUserId!,
    });
    await expect(requireAuth(mockAuthRequest(sessionB.accessToken))).resolves.toMatchObject({
      userId: createdUserId!,
    });

    // Revoke only Session A
    await revokeSessionById(createdUserId!, BigInt(payloadA.sid!), meta);

    // Session A access token must now be rejected, while Session B stays valid
    await expect(requireAuth(mockAuthRequest(sessionA.accessToken))).rejects.toThrow(
      /revoked/i
    );
    await expect(requireAuth(mockAuthRequest(sessionB.accessToken))).resolves.toMatchObject({
      userId: createdUserId!,
    });

    // Unbound access token (missing sid) must be rejected
    const unbound = signAccessToken(createdUserId!.toString(), "member", 60);
    await expect(requireAuth(mockAuthRequest(unbound.token))).rejects.toThrow(
      /missing session binding/i
    );

    // Malformed / non-numeric sid must be rejected
    const malformedSid = signAccessToken(createdUserId!.toString(), "member", {
      sessionId: "not-a-bigint",
      ttlSeconds: 60,
    });
    await expect(requireAuth(mockAuthRequest(malformedSid.token))).rejects.toThrow(
      /Invalid access token session/i
    );

    // Expired refresh_tokens row (revoked_at is null, expires_at in past) must be rejected
    const expiredSession = await prisma.refresh_tokens.create({
      data: {
        user_id: createdUserId!,
        token_hash: `expired-sid-${Date.now()}`,
        expires_at: new Date(Date.now() - 60_000),
      },
      select: { id: true },
    });
    const expiredSidToken = signAccessToken(createdUserId!.toString(), "member", {
      sessionId: expiredSession.id.toString(),
      ttlSeconds: 60,
    });
    await expect(requireAuth(mockAuthRequest(expiredSidToken.token))).rejects.toThrow(
      /revoked or expired/i
    );

    // Session belonging to another user (User B's sid inside User A's token) must be rejected
    const memberRole = await prisma.roles.findUniqueOrThrow({
      where: { code: "member" },
    });
    const userB = await prisma.users.create({
      data: {
        role_id: memberRole.id,
        full_name: "Auth Isolation User B",
        phone: testPhoneB,
        status: "active",
        activated_at: new Date(),
        password_hash: "test-placeholder-hash",
      },
    });
    createdUserBId = userB.id;
    const sessionUserB = await prisma.refresh_tokens.create({
      data: {
        user_id: userB.id,
        token_hash: `user-b-sid-${Date.now()}`,
        expires_at: new Date(Date.now() + 86_400_000),
      },
      select: { id: true },
    });
    const crossUserToken = signAccessToken(createdUserId!.toString(), "member", {
      sessionId: sessionUserB.id.toString(),
      ttlSeconds: 60,
    });
    await expect(requireAuth(mockAuthRequest(crossUserToken.token))).rejects.toThrow(
      /revoked or expired/i
    );
  });

  it("locks account after 5 consecutive failed login attempts", async () => {
    const lockoutInput = registerSchema.parse({
      fullName: "Lockout Test Member",
      phone: testPhoneLockout,
      email: testEmailLockout,
      password: "LockoutPassword123!",
    });
    const registered = await registerMember(lockoutInput, meta);
    createdLockoutUserId = BigInt(registered.user.id);

    for (let i = 0; i < 5; i++) {
      await expect(
        loginUser({ identifier: testPhoneLockout, password: "WrongPassword!" }, meta)
      ).rejects.toThrow(/Invalid credentials/i);
    }

    await expect(
      loginUser({ identifier: testPhoneLockout, password: "LockoutPassword123!" }, meta)
    ).rejects.toThrow(/locked/i);
  });
});
