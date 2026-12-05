import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { signAccessToken } from "@/lib/security/tokens";
import { clearRateLimitStore } from "@/lib/security/rate-limit";
import { formatDateOnly, getGymTodayDate } from "@/lib/utils/date";
import { GET as getGymInfoRoute } from "@/app/api/v1/gym/info/route";
import { POST as validateQrRoute } from "@/app/api/v1/checkin/validate/route";
import { GET as getCheckinStatusRoute } from "@/app/api/v1/checkin/status/route";
import { GET as listAttemptsRoute } from "@/app/api/v1/attendance/attempts/route";
import { GET as getQrRoute } from "@/app/api/v1/qr/route";
import { POST as rotateQrRoute } from "@/app/api/v1/attendance/qr-token/rotate/route";
import { POST as qrCheckInRoute } from "@/app/api/v1/attendance/qr-checkin/route";
import { POST as qrCheckOutRoute } from "@/app/api/v1/attendance/qr-checkout/route";

const suffix = Math.floor(100000 + Math.random() * 899999);
const ownerPhone = `+251951${suffix}`;
const recPhone = `+251952${suffix}`;
const memberPhone = `+251953${suffix}`;

let ownerUserId: bigint;
let recUserId: bigint;
let memberUserId: bigint;
let memberId: bigint;
let planId: bigint;
let membershipId: bigint;

let ownerToken: string;
let recToken: string;
let memberToken: string;

const createdQrIds: bigint[] = [];
const originalQrBaseUrl = process.env.QR_BASE_URL;
const originalQrSecret = process.env.QR_TOKEN_SECRET;

function makeRequest(
  url: string,
  options?: {
    method?: string;
    token?: string;
    body?: unknown;
    ip?: string;
  }
) {
  const headers = new Headers();
  if (options?.token) {
    headers.set("authorization", `Bearer ${options.token}`);
  }
  if (options?.ip) {
    headers.set("x-forwarded-for", options.ip);
  }
  if (options?.body !== undefined) {
    headers.set("content-type", "application/json");
  }
  return new NextRequest(url, {
    method: options?.method ?? "GET",
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

beforeAll(async () => {
  process.env.QR_BASE_URL = "https://portal.gym-example.test";
  process.env.QR_TOKEN_SECRET = "integration-qr-secret-at-least-32-chars";

  const ownerRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "owner" },
  });
  const recRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "receptionist" },
  });
  const memberRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "member" },
  });

  const ownerUser = await prisma.users.create({
    data: {
      role_id: ownerRole.id,
      full_name: "M15 Owner",
      phone: ownerPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-hash",
    },
  });
  ownerUserId = ownerUser.id;

  const recUser = await prisma.users.create({
    data: {
      role_id: recRole.id,
      full_name: "M15 Receptionist",
      phone: recPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-hash",
    },
  });
  recUserId = recUser.id;

  const memberUser = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "M15 Member",
      phone: memberPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-hash",
    },
  });
  memberUserId = memberUser.id;

  const future = new Date(Date.now() + 86_400_000);
  const [ownerSession, recSession, memberSession] = await Promise.all([
    prisma.refresh_tokens.create({
      data: { user_id: ownerUserId, token_hash: crypto.randomUUID(), expires_at: future },
      select: { id: true },
    }),
    prisma.refresh_tokens.create({
      data: { user_id: recUserId, token_hash: crypto.randomUUID(), expires_at: future },
      select: { id: true },
    }),
    prisma.refresh_tokens.create({
      data: { user_id: memberUserId, token_hash: crypto.randomUUID(), expires_at: future },
      select: { id: true },
    }),
  ]);
  ownerToken = signAccessToken(ownerUser.id.toString(), "owner", {
    sessionId: ownerSession.id.toString(),
  }).token;
  recToken = signAccessToken(recUser.id.toString(), "receptionist", {
    sessionId: recSession.id.toString(),
  }).token;
  memberToken = signAccessToken(memberUser.id.toString(), "member", {
    sessionId: memberSession.id.toString(),
  }).token;

  const member = await prisma.members.create({
    data: {
      user_id: memberUserId,
      created_by: ownerUserId,
    },
  });
  memberId = member.id;

  const plan = await prisma.membership_plans.create({
    data: {
      name: `M15 Plan ${suffix}`,
      duration_days: 30,
      price: 1500,
    },
  });
  planId = plan.id;

  const today = getGymTodayDate();
  const endDate = new Date(today.getTime() + 29 * 86_400_000);
  const membership = await prisma.memberships.create({
    data: {
      member_id: memberId,
      plan_id: planId,
      plan_name: plan.name,
      duration_days: 30,
      price_charged: 1500,
      prepaid_amount: 1500,
      start_date: today,
      end_date: endDate,
      created_by: ownerUserId,
    },
  });
  membershipId = membership.id;

  await prisma.gym_settings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      gym_name: "Addis Test Gym",
    },
  });
});

afterAll(async () => {
  clearRateLimitStore();

  if (originalQrBaseUrl === undefined) {
    delete process.env.QR_BASE_URL;
  } else {
    process.env.QR_BASE_URL = originalQrBaseUrl;
  }
  if (originalQrSecret === undefined) {
    delete process.env.QR_TOKEN_SECRET;
  } else {
    process.env.QR_TOKEN_SECRET = originalQrSecret;
  }

  await prisma.checkin_attempts.deleteMany({
    where: { member_id: memberId },
  });
  await prisma.attendance.deleteMany({
    where: { member_id: memberId },
  });
  await prisma.memberships.deleteMany({
    where: { id: membershipId },
  });
  await prisma.membership_plans.deleteMany({
    where: { id: planId },
  });
  await prisma.members.deleteMany({
    where: { id: memberId },
  });
  if (createdQrIds.length > 0) {
    await prisma.qr_tokens.deleteMany({
      where: { id: { in: createdQrIds } },
    });
  }
  await prisma.refresh_tokens.deleteMany({
    where: { user_id: { in: [ownerUserId, recUserId, memberUserId] } },
  });
  for (const userId of [memberUserId, recUserId, ownerUserId]) {
    try {
      await prisma.users.deleteMany({ where: { id: userId } });
    } catch {
      // Ignore FK constraint when user is referenced by append-only audit_logs
    }
  }
});

describe("Module 15: Check-in, QR & Gym Info integration tests", () => {
  it("GET /api/v1/gym/info is public and enforces rate limiting", async () => {
    clearRateLimitStore();
    const res = await getGymInfoRoute(
      makeRequest("http://localhost/api/v1/gym/info", { ip: "10.15.0.1" })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.gym_name).toBeTypeOf("string");
    expect(body.data.opening_time).toMatch(/^\d{2}:\d{2}$/);
    expect(body.data.closing_time).toMatch(/^\d{2}:\d{2}$/);
    expect(body.data.languages).toEqual(["en", "am", "om"]);

    for (let i = 0; i < 59; i++) {
      const r = await getGymInfoRoute(
        makeRequest("http://localhost/api/v1/gym/info", { ip: "10.15.0.1" })
      );
      expect(r.status).toBe(200);
    }
    const limited = await getGymInfoRoute(
      makeRequest("http://localhost/api/v1/gym/info", { ip: "10.15.0.1" })
    );
    expect(limited.status).toBe(429);
  });

  it("GET /api/v1/qr requires qr.manage, returns stable URL until rotation, and invalidates old token", async () => {
    const unauth = await getQrRoute(
      makeRequest("http://localhost/api/v1/qr")
    );
    expect(unauth.status).toBe(401);

    const forbidden = await getQrRoute(
      makeRequest("http://localhost/api/v1/qr", { token: memberToken })
    );
    expect(forbidden.status).toBe(403);

    const rot1Res = await rotateQrRoute(
      makeRequest("http://localhost/api/v1/attendance/qr-token/rotate", {
        method: "POST",
        token: ownerToken,
      })
    );
    expect(rot1Res.status).toBe(201);
    const rot1Body = await rot1Res.json();
    const firstToken = rot1Body.data.qr.rawToken as string;
    createdQrIds.push(BigInt(rot1Body.data.qr.qrTokenId));

    const qrGet1 = await getQrRoute(
      makeRequest("http://localhost/api/v1/qr", { token: ownerToken })
    );
    const qrGet2 = await getQrRoute(
      makeRequest("http://localhost/api/v1/qr", { token: ownerToken })
    );
    expect(qrGet1.status).toBe(200);
    expect(qrGet2.status).toBe(200);
    const qrBody1 = await qrGet1.json();
    const qrBody2 = await qrGet2.json();
    expect(qrBody1.data.qr_url).toBe(qrBody2.data.qr_url);
    expect(qrBody1.data.qr_url).toContain("https://portal.gym-example.test/checkin?token=");
    expect(qrBody1.data.is_active).toBe(true);

    const rot2Res = await rotateQrRoute(
      makeRequest("http://localhost/api/v1/attendance/qr-token/rotate", {
        method: "POST",
        token: ownerToken,
      })
    );
    expect(rot2Res.status).toBe(201);
    const rot2Body = await rot2Res.json();
    const secondToken = rot2Body.data.qr.rawToken as string;
    createdQrIds.push(BigInt(rot2Body.data.qr.qrTokenId));
    expect(secondToken).not.toBe(firstToken);

    const qrGet3 = await getQrRoute(
      makeRequest("http://localhost/api/v1/qr", { token: ownerToken })
    );
    const qrBody3 = await qrGet3.json();
    expect(qrBody3.data.qr_url).not.toBe(qrBody1.data.qr_url);

    // Old token must fail validation, new token must succeed
    clearRateLimitStore();
    const oldVal = await validateQrRoute(
      makeRequest("http://localhost/api/v1/checkin/validate", {
        method: "POST",
        body: { token: firstToken },
        ip: "10.15.0.2",
      })
    );
    expect((await oldVal.json()).data.valid).toBe(false);

    const newVal = await validateQrRoute(
      makeRequest("http://localhost/api/v1/checkin/validate", {
        method: "POST",
        body: { token: secondToken },
        ip: "10.15.0.2",
      })
    );
    const newValBody = await newVal.json();
    expect(newValBody.data.valid).toBe(true);
    expect(newValBody.data.gym_name).toBeTypeOf("string");
  });

  it("POST /api/v1/checkin/validate enforces rate limit on public requests", async () => {
    clearRateLimitStore();
    for (let i = 0; i < 30; i++) {
      const r = await validateQrRoute(
        makeRequest("http://localhost/api/v1/checkin/validate", {
          method: "POST",
          body: { token: "nonexistent-qr-token-12345" },
          ip: "10.15.0.3",
        })
      );
      expect(r.status).toBe(200);
    }
    const limited = await validateQrRoute(
      makeRequest("http://localhost/api/v1/checkin/validate", {
        method: "POST",
        body: { token: "nonexistent-qr-token-12345" },
        ip: "10.15.0.3",
      })
    );
    expect(limited.status).toBe(429);
  });

  it("GET /api/v1/checkin/status tracks not_checked_in -> checked_in -> checked_out and GET /api/v1/attendance/attempts filters & paginates", async () => {
    const unauthStatus = await getCheckinStatusRoute(
      makeRequest("http://localhost/api/v1/checkin/status")
    );
    expect(unauthStatus.status).toBe(401);

    const nonMemberStatus = await getCheckinStatusRoute(
      makeRequest("http://localhost/api/v1/checkin/status", {
        token: ownerToken,
      })
    );
    expect(nonMemberStatus.status).toBe(403);

    // 1. Initially not checked in
    const s1 = await getCheckinStatusRoute(
      makeRequest("http://localhost/api/v1/checkin/status", {
        token: memberToken,
      })
    );
    expect(s1.status).toBe(200);
    expect((await s1.json()).data).toEqual({
      state: "not_checked_in",
      attendance: null,
    });

    // Get current active QR token
    const qrRes = await getQrRoute(
      makeRequest("http://localhost/api/v1/qr", { token: ownerToken })
    );
    const qrUrl = new URL((await qrRes.json()).data.qr_url);
    const activeToken = qrUrl.searchParams.get("token")!;

    // 2. Rejected check-in attempt (invalid QR) -> recorded in checkin_attempts
    const badCheckin = await qrCheckInRoute(
      makeRequest("http://localhost/api/v1/attendance/qr-checkin", {
        method: "POST",
        token: memberToken,
        body: { qrToken: "invalid-qr-token-attempt-123" },
      })
    );
    expect(badCheckin.status).toBe(400);

    // 3. Successful check-in
    const goodCheckin = await qrCheckInRoute(
      makeRequest("http://localhost/api/v1/attendance/qr-checkin", {
        method: "POST",
        token: memberToken,
        body: { qrToken: activeToken },
      })
    );
    expect(goodCheckin.status).toBe(201);

    const s2 = await getCheckinStatusRoute(
      makeRequest("http://localhost/api/v1/checkin/status", {
        token: memberToken,
      })
    );
    const s2Body = await s2.json();
    expect(s2Body.data.state).toBe("checked_in");
    expect(s2Body.data.attendance.memberId).toBe(memberId.toString());

    // 4. Check-out
    const checkout = await qrCheckOutRoute(
      makeRequest("http://localhost/api/v1/attendance/qr-checkout", {
        method: "POST",
        token: memberToken,
        body: { qrToken: activeToken },
      })
    );
    expect(checkout.status).toBe(200);

    const s3 = await getCheckinStatusRoute(
      makeRequest("http://localhost/api/v1/checkin/status", {
        token: memberToken,
      })
    );
    const s3Body = await s3.json();
    expect(s3Body.data.state).toBe("checked_out");
    expect(s3Body.data.attendance.checkedOutAt).not.toBeNull();

    // 5. Attendance attempts endpoint (permission + filtering + pagination)
    const forbiddenAttempts = await listAttemptsRoute(
      makeRequest("http://localhost/api/v1/attendance/attempts", {
        token: memberToken,
      })
    );
    expect(forbiddenAttempts.status).toBe(403);

    const todayStr = formatDateOnly(getGymTodayDate());
    const attemptsAll = await listAttemptsRoute(
      makeRequest(
        `http://localhost/api/v1/attendance/attempts?member_id=${memberId.toString()}&from=${todayStr}&to=${todayStr}&page=1&limit=1`,
        { token: recToken }
      )
    );
    expect(attemptsAll.status).toBe(200);
    const attemptsAllBody = await attemptsAll.json();
    expect(attemptsAllBody.data.items).toHaveLength(1);
    expect(attemptsAllBody.data.pagination.total).toBeGreaterThanOrEqual(2);
    expect(attemptsAllBody.data.pagination.limit).toBe(1);

    const attemptsRejected = await listAttemptsRoute(
      makeRequest(
        `http://localhost/api/v1/attendance/attempts?member_id=${memberId.toString()}&result=invalid_qr`,
        { token: recToken }
      )
    );
    expect(attemptsRejected.status).toBe(200);
    const rejectedBody = await attemptsRejected.json();
    expect(rejectedBody.data.items.length).toBeGreaterThanOrEqual(1);
    expect(rejectedBody.data.items[0].result).toBe("invalid_qr");
    expect(rejectedBody.data.items[0].member.id).toBe(memberId.toString());
  });

  it("GET /api/v1/qr returns 409 QR_ROTATION_REQUIRED for legacy random qr_tokens until rotated", async () => {
    await prisma.qr_tokens.updateMany({
      where: { is_active: true },
      data: { is_active: false, revoked_at: new Date() },
    });

    const legacyRawToken = `legacy-random-qr-${suffix}-${crypto.randomUUID()}`;
    const legacyHash = crypto
      .createHash("sha256")
      .update(legacyRawToken)
      .digest("hex");
    const legacyRow = await prisma.qr_tokens.create({
      data: {
        token_hash: legacyHash,
        is_active: true,
        created_by: ownerUserId,
      },
    });
    createdQrIds.push(legacyRow.id);

    const legacyGet = await getQrRoute(
      makeRequest("http://localhost/api/v1/qr", { token: ownerToken })
    );
    expect(legacyGet.status).toBe(409);
    const legacyBody = await legacyGet.json();
    expect(legacyBody.success).toBe(false);
    expect(legacyBody.error.details.code).toBe("QR_ROTATION_REQUIRED");

    // Legacy token still validates for check-in before rotation
    clearRateLimitStore();
    const legacyValidate = await validateQrRoute(
      makeRequest("http://localhost/api/v1/checkin/validate", {
        method: "POST",
        body: { token: legacyRawToken },
        ip: "10.15.0.4",
      })
    );
    expect(legacyValidate.status).toBe(200);
    expect((await legacyValidate.json()).data.valid).toBe(true);

    // Rotating upgrades cleanly to HMAC-derived QR
    const rotated = await rotateQrRoute(
      makeRequest("http://localhost/api/v1/attendance/qr-token/rotate", {
        method: "POST",
        token: ownerToken,
      })
    );
    expect(rotated.status).toBe(201);
    const rotBody = await rotated.json();
    createdQrIds.push(BigInt(rotBody.data.qr.qrTokenId));

    const upgradedGet = await getQrRoute(
      makeRequest("http://localhost/api/v1/qr", { token: ownerToken })
    );
    expect(upgradedGet.status).toBe(200);
    expect((await upgradedGet.json()).data.qr_url).toContain(
      encodeURIComponent(rotBody.data.qr.rawToken)
    );
  });
});
