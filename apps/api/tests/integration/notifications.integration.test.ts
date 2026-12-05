import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { signAccessToken } from "@/lib/security/tokens";
import { addDaysToDate, getGymTodayDate } from "@/lib/utils/date";
import { GET as listNotificationsRoute } from "@/app/api/v1/notifications/route";
import { GET as unreadCountRoute } from "@/app/api/v1/notifications/unread-count/route";
import { POST as markReadRoute } from "@/app/api/v1/notifications/[id]/read/route";
import { POST as markAllReadRoute } from "@/app/api/v1/notifications/read-all/route";
import { POST as registerPushTokenRoute } from "@/app/api/v1/me/push-tokens/route";
import { DELETE as removePushTokenRoute } from "@/app/api/v1/me/push-tokens/[token]/route";
import { GET as cronExpiryRoute } from "@/app/api/v1/internal/cron/expiry-notifications/route";

const suffix = Math.floor(100000 + Math.random() * 899999);
const user1Phone = `+251991${suffix}`;
const user2Phone = `+251992${suffix}`;
const originalCronSecret = process.env.CRON_SECRET;

let user1Id: bigint;
let user2Id: bigint;
let member1Id: bigint;
let planId: bigint;
let membershipId: bigint;
let user1Token: string;
let user2Token: string;

const createdTokens: string[] = [];

function definedIds(ids: Array<bigint | undefined>): bigint[] {
  return ids.filter((id): id is bigint => id !== undefined);
}

function makeRequest(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
): NextRequest {
  const headers = new Headers();
  if (options.token) {
    headers.set("authorization", `Bearer ${options.token}`);
  }
  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
  }
  return new NextRequest(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

beforeAll(async () => {
  const memberRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "member" },
  });

  const u1 = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "Notif Test User One",
      phone: user1Phone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  user1Id = u1.id;
  const u1Session = await prisma.refresh_tokens.create({
    data: {
      user_id: u1.id,
      token_hash: `notif-u1-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  user1Token = signAccessToken(u1.id.toString(), "member", {
    sessionId: u1Session.id.toString(),
  }).token;

  const m1 = await prisma.members.create({
    data: { user_id: u1.id, created_by: u1.id },
  });
  member1Id = m1.id;

  const u2 = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "Notif Test User Two",
      phone: user2Phone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  user2Id = u2.id;
  const u2Session = await prisma.refresh_tokens.create({
    data: {
      user_id: u2.id,
      token_hash: `notif-u2-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  user2Token = signAccessToken(u2.id.toString(), "member", {
    sessionId: u2Session.id.toString(),
  }).token;

  // Create an expiring membership (3 days left) for generate_expiry_notifications()
  const plan = await prisma.membership_plans.create({
    data: {
      name: `Notif Test Plan ${suffix}`,
      duration_days: 30,
      price: 1000,
    },
  });
  planId = plan.id;

  const gymToday = getGymTodayDate();
  const start = addDaysToDate(gymToday, -27);
  const end = addDaysToDate(gymToday, 3);
  const ms = await prisma.memberships.create({
    data: {
      member_id: member1Id,
      plan_id: planId,
      plan_name: plan.name,
      duration_days: 30,
      price_charged: 1000,
      start_date: start,
      end_date: end,
      created_by: user1Id,
    },
  });
  membershipId = ms.id;
});

afterEach(() => {
  if (originalCronSecret === undefined) {
    delete process.env.CRON_SECRET;
  } else {
    process.env.CRON_SECRET = originalCronSecret;
  }
});

afterAll(async () => {
  const userIds = definedIds([user1Id, user2Id]);

  if (createdTokens.length > 0) {
    await prisma.push_tokens.deleteMany({
      where: { token: { in: createdTokens } },
    });
  }
  if (userIds.length > 0) {
    await prisma.notifications.deleteMany({
      where: { user_id: { in: userIds } },
    });
    await prisma.push_tokens.deleteMany({
      where: { user_id: { in: userIds } },
    });
  }
  if (membershipId !== undefined) {
    await prisma.memberships.deleteMany({ where: { id: membershipId } });
  }
  if (planId !== undefined) {
    await prisma.membership_plans.deleteMany({ where: { id: planId } });
  }
  if (member1Id !== undefined) {
    await prisma.members.deleteMany({ where: { id: member1Id } });
  }
  if (userIds.length > 0) {
    await prisma.refresh_tokens.deleteMany({
      where: { user_id: { in: userIds } },
    });
    try {
      await prisma.users.deleteMany({ where: { id: { in: userIds } } });
    } catch {
      // audit_logs has forbid_delete and NO ACTION FK to users
    }
  }
});

describe("Module 12 — Notifications & Push Tokens (integration)", () => {
  it("lists notifications with pagination/unread_only, counts unread, marks read/read-all, and isolates users", async () => {
    // Unauthenticated rejected
    expect(
      (await listNotificationsRoute(makeRequest("/api/v1/notifications"))).status
    ).toBe(401);

    const n1 = await prisma.notifications.create({
      data: {
        user_id: user1Id,
        type: "alert",
        title: "First Alert",
        body: "Body 1",
        data: { seq: 1 },
      },
    });
    const n2 = await prisma.notifications.create({
      data: {
        user_id: user1Id,
        type: "payment_received",
        title: "Payment Confirmed",
        data: { seq: 2 },
      },
    });
    const nOther = await prisma.notifications.create({
      data: {
        user_id: user2Id,
        type: "alert",
        title: "User 2 Alert",
        data: {},
      },
    });

    // Unread count for user1 = 2
    const countRes1 = await unreadCountRoute(
      makeRequest("/api/v1/notifications/unread-count", { token: user1Token })
    );
    expect(countRes1.status).toBe(200);
    expect((await countRes1.json()).data.unread).toBe(2);

    // List user1 notifications (newest first) + pagination
    const listRes = await listNotificationsRoute(
      makeRequest("/api/v1/notifications?page=1&page_size=1", {
        token: user1Token,
      })
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.data.items).toHaveLength(1);
    expect(listJson.data.items[0].id).toBe(n2.id.toString());

    // User2 cannot mark User1's notification read (404)
    const crossReadRes = await markReadRoute(
      makeRequest(`/api/v1/notifications/${n1.id}/read`, {
        method: "POST",
        token: user2Token,
      }),
      { params: Promise.resolve({ id: n1.id.toString() }) }
    );
    expect(crossReadRes.status).toBe(404);

    // Invalid notification ID -> 400
    const badIdRes = await markReadRoute(
      makeRequest("/api/v1/notifications/not-a-number/read", {
        method: "POST",
        token: user1Token,
      }),
      { params: Promise.resolve({ id: "not-a-number" }) }
    );
    expect(badIdRes.status).toBe(400);

    // User1 marks n1 read -> sets read_at, unread_only returns only n2
    const readRes = await markReadRoute(
      makeRequest(`/api/v1/notifications/${n1.id}/read`, {
        method: "POST",
        token: user1Token,
      }),
      { params: Promise.resolve({ id: n1.id.toString() }) }
    );
    expect(readRes.status).toBe(200);
    const readJson = await readRes.json();
    expect(readJson.data.notification.is_read).toBe(true);
    expect(readJson.data.notification.read_at).toBeTruthy();

    const unreadOnlyRes = await listNotificationsRoute(
      makeRequest("/api/v1/notifications?unread_only=true", {
        token: user1Token,
      })
    );
    const unreadOnlyJson = await unreadOnlyRes.json();
    expect(unreadOnlyJson.data.items.map((i: { id: string }) => i.id)).toEqual([
      n2.id.toString(),
    ]);

    // Mark all read for user1 does not affect user2
    const readAllRes = await markAllReadRoute(
      makeRequest("/api/v1/notifications/read-all", {
        method: "POST",
        token: user1Token,
      })
    );
    expect(readAllRes.status).toBe(200);
    expect((await readAllRes.json()).data.updated_count).toBe(1);

    const u2CountRes = await unreadCountRoute(
      makeRequest("/api/v1/notifications/unread-count", { token: user2Token })
    );
    expect((await u2CountRes.json()).data.unread).toBe(1);

    const nOtherRow = await prisma.notifications.findUniqueOrThrow({
      where: { id: nOther.id },
    });
    expect(nOtherRow.is_read).toBe(false);
  });

  it("registers, upserts on shared-device account switching, and removes push tokens", async () => {
    const deviceToken = `fcm-shared-device-${Date.now()}-${suffix}`;
    createdTokens.push(deviceToken);

    // Invalid platform / empty token rejected (400)
    expect(
      (
        await registerPushTokenRoute(
          makeRequest("/api/v1/me/push-tokens", {
            method: "POST",
            token: user1Token,
            body: { token: deviceToken, platform: "windows" },
          })
        )
      ).status
    ).toBe(400);

    expect(
      (
        await registerPushTokenRoute(
          makeRequest("/api/v1/me/push-tokens", {
            method: "POST",
            token: user1Token,
            body: { token: "  ", platform: "android" },
          })
        )
      ).status
    ).toBe(400);

    // User1 registers token
    const reg1 = await registerPushTokenRoute(
      makeRequest("/api/v1/me/push-tokens", {
        method: "POST",
        token: user1Token,
        body: { token: deviceToken, platform: "android" },
      })
    );
    expect(reg1.status).toBe(200);

    // Shared device switches to User2 -> upserts user_id & platform cleanly
    const reg2 = await registerPushTokenRoute(
      makeRequest("/api/v1/me/push-tokens", {
        method: "POST",
        token: user2Token,
        body: { token: deviceToken, platform: "ios" },
      })
    );
    expect(reg2.status).toBe(200);

    const tokenRow = await prisma.push_tokens.findUniqueOrThrow({
      where: { token: deviceToken },
    });
    expect(tokenRow.user_id).toBe(user2Id);
    expect(tokenRow.platform).toBe("ios");

    // User1 can no longer delete the token owned by User2 (404)
    const delByU1 = await removePushTokenRoute(
      makeRequest(`/api/v1/me/push-tokens/${deviceToken}`, {
        method: "DELETE",
        token: user1Token,
      }),
      { params: Promise.resolve({ token: deviceToken }) }
    );
    expect(delByU1.status).toBe(404);

    // User2 deletes the token (200)
    const delByU2 = await removePushTokenRoute(
      makeRequest(`/api/v1/me/push-tokens/${deviceToken}`, {
        method: "DELETE",
        token: user2Token,
      }),
      { params: Promise.resolve({ token: deviceToken }) }
    );
    expect(delByU2.status).toBe(200);
    expect(
      await prisma.push_tokens.findUnique({ where: { token: deviceToken } })
    ).toBeNull();
  });

  it("secures cron endpoint with CRON_SECRET and runs generate_expiry_notifications() idempotently", async () => {
    // Missing CRON_SECRET env fails closed (401)
    delete process.env.CRON_SECRET;
    expect(
      (
        await cronExpiryRoute(
          makeRequest("/api/v1/internal/cron/expiry-notifications", {
            token: "any-token",
          })
        )
      ).status
    ).toBe(401);

    // Wrong secret or ordinary user JWT rejected (401)
    process.env.CRON_SECRET = `test-cron-secret-${suffix}`;
    expect(
      (
        await cronExpiryRoute(
          makeRequest("/api/v1/internal/cron/expiry-notifications", {
            token: user1Token,
          })
        )
      ).status
    ).toBe(401);

    // Valid CRON_SECRET creates expiry notification for member1's 3-day-left membership
    const run1 = await cronExpiryRoute(
      makeRequest("/api/v1/internal/cron/expiry-notifications", {
        token: process.env.CRON_SECRET,
      })
    );
    expect(run1.status).toBe(200);
    const run1Json = await run1.json();
    expect(run1Json.data.created).toBeGreaterThanOrEqual(1);

    const expiryNotifs = await prisma.notifications.findMany({
      where: {
        user_id: user1Id,
        dedupe_key: `expiry:${membershipId}:3`,
      },
    });
    expect(expiryNotifs).toHaveLength(1);

    // Second run on the same day is idempotent (no duplicate created for this membership)
    const run2 = await cronExpiryRoute(
      makeRequest("/api/v1/internal/cron/expiry-notifications", {
        token: process.env.CRON_SECRET,
      })
    );
    expect(run2.status).toBe(200);
    expect((await run2.json()).data.created).toBe(0);

    const expiryNotifsAfter = await prisma.notifications.findMany({
      where: {
        user_id: user1Id,
        dedupe_key: `expiry:${membershipId}:3`,
      },
    });
    expect(expiryNotifsAfter).toHaveLength(1);
  });
});
