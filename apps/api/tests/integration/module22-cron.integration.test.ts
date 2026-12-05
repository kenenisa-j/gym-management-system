import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { addDaysToDate, getGymTodayDate } from "@/lib/utils/date";
import { GET as autoCloseRoute } from "@/app/api/v1/internal/cron/auto-close-visits/route";
import { GET as cleanupRoute } from "@/app/api/v1/internal/cron/cleanup/route";

const suffix = Math.floor(100000 + Math.random() * 899999);
const userPhone = `+251988${suffix}`;
const CRON_SECRET = `test-cron-secret-${suffix}-${crypto.randomUUID()}`;
const originalCronSecret = process.env.CRON_SECRET;

let userId: bigint;
let memberId: bigint;
let qrTokenId: bigint;
let openPastAttendanceId: bigint;
let closedPastAttendanceId: bigint;
let originalAutoCloseSetting: boolean | null = null;

const createdAuthCodeIds: bigint[] = [];
const createdRefreshTokenIds: bigint[] = [];

function makeCronRequest(path: string, authHeader?: string) {
  const headers = new Headers();
  if (authHeader) {
    headers.set("authorization", authHeader);
  }
  return new NextRequest(`http://localhost${path}`, {
    method: "GET",
    headers,
  });
}

beforeAll(async () => {
  process.env.CRON_SECRET = CRON_SECRET;

  const memberRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "member" },
  });

  const user = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "M22 Cron Test User",
      phone: userPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-hash",
    },
  });
  userId = user.id;

  const member = await prisma.members.create({
    data: { user_id: userId },
  });
  memberId = member.id;

  // Non-active QR token to confirm cleanup never deletes qr_tokens
  const qr = await prisma.qr_tokens.create({
    data: {
      token_hash: `m22-qr-${crypto.randomUUID()}`,
      is_active: false,
      revoked_at: new Date(Date.now() - 40 * 86_400_000),
      created_by: userId,
    },
  });
  qrTokenId = qr.id;

  const settings = await prisma.gym_settings.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, gym_name: "My Gym" },
  });
  originalAutoCloseSetting = settings.auto_close_open_visits;

  const today = getGymTodayDate();
  const twoDaysAgo = addDaysToDate(today, -2);
  const threeDaysAgo = addDaysToDate(today, -3);

  // Open visit from 2 days ago (eligible for auto-close)
  const openAtt = await prisma.attendance.create({
    data: {
      member_id: memberId,
      local_date: twoDaysAgo,
      checked_in_at: new Date(twoDaysAgo.getTime() + 8 * 3600 * 1000),
      check_in_method: "qr",
      qr_token_id: qrTokenId,
    },
  });
  openPastAttendanceId = openAtt.id;

  // Already closed visit from 3 days ago (must remain untouched)
  const closedAt = new Date(threeDaysAgo.getTime() + 10 * 3600 * 1000);
  const closedAtt = await prisma.attendance.create({
    data: {
      member_id: memberId,
      local_date: threeDaysAgo,
      checked_in_at: new Date(threeDaysAgo.getTime() + 8 * 3600 * 1000),
      checked_out_at: closedAt,
      check_in_method: "qr",
      check_out_method: "qr",
      auto_closed: false,
    },
  });
  closedPastAttendanceId = closedAtt.id;
});

afterAll(async () => {
  if (originalCronSecret === undefined) {
    delete process.env.CRON_SECRET;
  } else {
    process.env.CRON_SECRET = originalCronSecret;
  }

  if (originalAutoCloseSetting !== null) {
    await prisma.gym_settings.update({
      where: { id: 1 },
      data: { auto_close_open_visits: originalAutoCloseSetting },
    });
  }

  await prisma.attendance.deleteMany({
    where: { id: { in: [openPastAttendanceId, closedPastAttendanceId] } },
  });
  await prisma.qr_tokens.deleteMany({
    where: { id: qrTokenId },
  });
  if (createdAuthCodeIds.length > 0) {
    await prisma.auth_codes.deleteMany({
      where: { id: { in: createdAuthCodeIds } },
    });
  }
  if (createdRefreshTokenIds.length > 0) {
    await prisma.refresh_tokens.deleteMany({
      where: { id: { in: createdRefreshTokenIds } },
    });
  }
  await prisma.members.deleteMany({
    where: { id: memberId },
  });
  try {
    await prisma.users.deleteMany({ where: { id: userId } });
  } catch {
    // Ignore FK if referenced by append-only audit_logs
  }
});

describe("Module 22: Internal Cron Jobs integration tests", () => {
  it("enforces CRON_SECRET bearer auth on both cron endpoints", async () => {
    const r1 = await autoCloseRoute(
      makeCronRequest("/api/v1/internal/cron/auto-close-visits")
    );
    expect(r1.status).toBe(401);

    const r2 = await cleanupRoute(
      makeCronRequest("/api/v1/internal/cron/cleanup", "Bearer wrong-secret")
    );
    expect(r2.status).toBe(401);
  });

  it("auto-close respects gym_settings, closes eligible past visits idempotently, handles concurrency, and audits", async () => {
    // 1. When disabled in gym_settings, closes 0 rows
    await prisma.gym_settings.update({
      where: { id: 1 },
      data: { auto_close_open_visits: false },
    });
    const disabledRes = await autoCloseRoute(
      makeCronRequest(
        "/api/v1/internal/cron/auto-close-visits",
        `Bearer ${CRON_SECRET}`
      )
    );
    expect(disabledRes.status).toBe(200);
    expect((await disabledRes.json()).data.affected).toBe(0);

    // 2. Enable and run concurrently
    await prisma.gym_settings.update({
      where: { id: 1 },
      data: { auto_close_open_visits: true },
    });
    const [resA, resB] = await Promise.all([
      autoCloseRoute(
        makeCronRequest(
          "/api/v1/internal/cron/auto-close-visits",
          `Bearer ${CRON_SECRET}`
        )
      ),
      autoCloseRoute(
        makeCronRequest(
          "/api/v1/internal/cron/auto-close-visits",
          `Bearer ${CRON_SECRET}`
        )
      ),
    ]);
    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);

    const bodyA = (await resA.json()).data;
    const bodyB = (await resB.json()).data;
    expect(bodyA.job).toBe("auto-close-visits");
    expect(bodyA.affected + bodyB.affected).toBeGreaterThanOrEqual(1);

    const closedOpen = await prisma.attendance.findUniqueOrThrow({
      where: { id: openPastAttendanceId },
    });
    expect(closedOpen.checked_out_at).not.toBeNull();
    expect(closedOpen.auto_closed).toBe(true);

    const alreadyClosed = await prisma.attendance.findUniqueOrThrow({
      where: { id: closedPastAttendanceId },
    });
    expect(alreadyClosed.auto_closed).toBe(false);

    // 3. Repeated run is idempotent (0 affected)
    const repeatRes = await autoCloseRoute(
      makeCronRequest(
        "/api/v1/internal/cron/auto-close-visits",
        `Bearer ${CRON_SECRET}`
      )
    );
    expect(repeatRes.status).toBe(200);
    expect((await repeatRes.json()).data.affected).toBe(0);

    const audit = await prisma.audit_logs.findFirst({
      where: { action: "cron.auto_close_visits", entity_id: "auto-close-visits" },
      orderBy: { created_at: "desc" },
    });
    expect(audit).not.toBeNull();
    expect(audit?.actor_id).toBeNull();
    expect(JSON.stringify(audit?.after_data)).not.toContain(CRON_SECRET);
  });

  it("cleanup deletes only >=30-day expired/consumed/revoked auth_codes and refresh_tokens and audits", async () => {
    const nowMs = Date.now();
    const oldDate = new Date(nowMs - 31 * 86_400_000);
    const recentDate = new Date(nowMs - 5 * 86_400_000);
    const futureDate = new Date(nowMs + 10 * 86_400_000);

    // Clear any pre-existing >=30d expired rows first so affected count is exact
    await cleanupRoute(
      makeCronRequest("/api/v1/internal/cron/cleanup", `Bearer ${CRON_SECRET}`)
    );

    const acExpiredOld = await prisma.auth_codes.create({
      data: {
        user_id: userId,
        purpose: "activation",
        channel: "sms",
        code_hash: "h1",
        expires_at: oldDate,
      },
    });
    const acConsumedOld = await prisma.auth_codes.create({
      data: {
        user_id: userId,
        purpose: "activation",
        channel: "sms",
        code_hash: "h2",
        expires_at: recentDate,
        consumed_at: oldDate,
      },
    });
    const acRecentExpired = await prisma.auth_codes.create({
      data: {
        user_id: userId,
        purpose: "activation",
        channel: "sms",
        code_hash: "h3",
        expires_at: recentDate,
      },
    });
    const acRecentConsumed = await prisma.auth_codes.create({
      data: {
        user_id: userId,
        purpose: "activation",
        channel: "sms",
        code_hash: "h4",
        expires_at: futureDate,
        consumed_at: recentDate,
      },
    });
    createdAuthCodeIds.push(
      acExpiredOld.id,
      acConsumedOld.id,
      acRecentExpired.id,
      acRecentConsumed.id
    );

    const rtExpiredOld = await prisma.refresh_tokens.create({
      data: {
        user_id: userId,
        token_hash: `rt-old-exp-${crypto.randomUUID()}`,
        expires_at: oldDate,
      },
    });
    const rtRevokedOld = await prisma.refresh_tokens.create({
      data: {
        user_id: userId,
        token_hash: `rt-old-rev-${crypto.randomUUID()}`,
        expires_at: futureDate,
        revoked_at: oldDate,
      },
    });
    const rtRecentRevoked = await prisma.refresh_tokens.create({
      data: {
        user_id: userId,
        token_hash: `rt-rec-rev-${crypto.randomUUID()}`,
        expires_at: futureDate,
        revoked_at: recentDate,
      },
    });
    const rtActive = await prisma.refresh_tokens.create({
      data: {
        user_id: userId,
        token_hash: `rt-active-${crypto.randomUUID()}`,
        expires_at: futureDate,
      },
    });
    createdRefreshTokenIds.push(
      rtExpiredOld.id,
      rtRevokedOld.id,
      rtRecentRevoked.id,
      rtActive.id
    );

    const res = await cleanupRoute(
      makeCronRequest("/api/v1/internal/cron/cleanup", `Bearer ${CRON_SECRET}`)
    );
    expect(res.status).toBe(200);
    const body = (await res.json()).data;
    expect(body.job).toBe("cleanup");
    expect(body.affected).toBe(4);
    expect(body.ran_at).toBeTruthy();

    // Verify deleted vs preserved
    const remainingAuth = await prisma.auth_codes.findMany({
      where: { id: { in: createdAuthCodeIds } },
      select: { id: true },
    });
    expect(remainingAuth.map((r) => r.id)).toEqual(
      expect.arrayContaining([acRecentExpired.id, acRecentConsumed.id])
    );
    expect(remainingAuth).toHaveLength(2);

    const remainingRt = await prisma.refresh_tokens.findMany({
      where: { id: { in: createdRefreshTokenIds } },
      select: { id: true },
    });
    expect(remainingRt.map((r) => r.id)).toEqual(
      expect.arrayContaining([rtRecentRevoked.id, rtActive.id])
    );
    expect(remainingRt).toHaveLength(2);

    // QR token must remain untouched
    const qrStillThere = await prisma.qr_tokens.findUnique({
      where: { id: qrTokenId },
    });
    expect(qrStillThere).not.toBeNull();

    // Repeated run affects 0
    const repeatRes = await cleanupRoute(
      makeCronRequest("/api/v1/internal/cron/cleanup", `Bearer ${CRON_SECRET}`)
    );
    expect(repeatRes.status).toBe(200);
    expect((await repeatRes.json()).data.affected).toBe(0);

    const audit = await prisma.audit_logs.findFirst({
      where: { action: "cron.cleanup", entity_id: "cleanup" },
      orderBy: { created_at: "desc" },
    });
    expect(audit).not.toBeNull();
    expect(audit?.actor_id).toBeNull();
    expect(JSON.stringify(audit?.after_data)).not.toContain(CRON_SECRET);
  });
});
