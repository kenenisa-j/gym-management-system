import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { signAccessToken } from "@/lib/security/tokens";
import { formatDateOnly, getGymTodayDate } from "@/lib/utils/date";
import {
  GET as getSettingsRoute,
  PATCH as patchSettingsRoute,
} from "@/app/api/v1/settings/route";
import { GET as listAuditLogsRoute } from "@/app/api/v1/audit-logs/route";

const suffix = Math.floor(100000 + Math.random() * 899999);
const ownerPhone = `+251991${suffix}`;
const memberPhone = `+251992${suffix}`;

let ownerUserId: bigint;
let memberUserId: bigint;
let ownerToken: string;
let memberToken: string;

let originalSettings: {
  gym_name: string;
  grace_days: number;
  busy_quiet_below_pct: number;
  busy_busy_above_pct: number;
} | null = null;

function makeRequest(
  url: string,
  options?: { method?: string; token?: string; body?: unknown }
) {
  const headers = new Headers();
  if (options?.token) {
    headers.set("authorization", `Bearer ${options.token}`);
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
  const ownerRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "owner" },
  });
  const memberRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "member" },
  });

  const ownerUser = await prisma.users.create({
    data: {
      role_id: ownerRole.id,
      full_name: "M20 Owner",
      phone: ownerPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-hash",
    },
  });
  ownerUserId = ownerUser.id;
  ownerToken = signAccessToken(ownerUser.id.toString(), "owner").token;

  const memberUser = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "M20 Member",
      phone: memberPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-hash",
    },
  });
  memberUserId = memberUser.id;
  memberToken = signAccessToken(memberUser.id.toString(), "member").token;

  const future = new Date(Date.now() + 86_400_000);
  const [ownerSession, memberSession] = await Promise.all([
    prisma.refresh_tokens.create({
      data: { user_id: ownerUserId, token_hash: crypto.randomUUID(), expires_at: future },
      select: { id: true },
    }),
    prisma.refresh_tokens.create({
      data: { user_id: memberUserId, token_hash: crypto.randomUUID(), expires_at: future },
      select: { id: true },
    }),
  ]);
  ownerToken = signAccessToken(ownerUserId.toString(), "owner", {
    sessionId: ownerSession.id.toString(),
  }).token;
  memberToken = signAccessToken(memberUserId.toString(), "member", {
    sessionId: memberSession.id.toString(),
  }).token;

  const existing = await prisma.gym_settings.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, gym_name: "My Gym" },
  });
  originalSettings = {
    gym_name: existing.gym_name,
    grace_days: existing.grace_days,
    busy_quiet_below_pct: existing.busy_quiet_below_pct,
    busy_busy_above_pct: existing.busy_busy_above_pct,
  };
});

afterAll(async () => {
  if (originalSettings) {
    await prisma.gym_settings.update({
      where: { id: 1 },
      data: originalSettings,
    });
  }
  await prisma.refresh_tokens.deleteMany({
    where: { user_id: { in: [ownerUserId, memberUserId] } },
  });
  for (const uid of [memberUserId, ownerUserId]) {
    try {
      await prisma.users.deleteMany({ where: { id: uid } });
    } catch {
      // Ignore FK constraint from append-only audit_logs
    }
  }
});

describe("Module 20: Settings & Audit Logs integration tests", () => {
  it("GET & PATCH /api/v1/settings enforce permissions, constraints, read-only fields, and audit logging", async () => {
    const unauth = await getSettingsRoute(
      makeRequest("http://localhost/api/v1/settings")
    );
    expect(unauth.status).toBe(401);

    const forbidden = await getSettingsRoute(
      makeRequest("http://localhost/api/v1/settings", { token: memberToken })
    );
    expect(forbidden.status).toBe(403);

    const getRes = await getSettingsRoute(
      makeRequest("http://localhost/api/v1/settings", { token: ownerToken })
    );
    expect(getRes.status).toBe(200);
    const current = (await getRes.json()).data;
    expect(current.currency).toBe("ETB");
    expect(current.timezone).toBe("Africa/Addis_Ababa");

    // Rejects modifying read-only currency/timezone
    const badCurrency = await patchSettingsRoute(
      makeRequest("http://localhost/api/v1/settings", {
        method: "PATCH",
        token: ownerToken,
        body: { currency: "USD" },
      })
    );
    expect(badCurrency.status).toBe(400);

    // Rejects invalid threshold ordering (quiet >= busy)
    const badThresholds = await patchSettingsRoute(
      makeRequest("http://localhost/api/v1/settings", {
        method: "PATCH",
        token: ownerToken,
        body: { busy_quiet_below_pct: 70, busy_busy_above_pct: 60 },
      })
    );
    expect(badThresholds.status).toBe(400);

    // Valid update
    const updatedName = `Addis Gym ${suffix}`;
    const patchRes = await patchSettingsRoute(
      makeRequest("http://localhost/api/v1/settings", {
        method: "PATCH",
        token: ownerToken,
        body: {
          gym_name: updatedName,
          grace_days: 2,
          busy_quiet_below_pct: 25,
          busy_busy_above_pct: 75,
        },
      })
    );
    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()).data;
    expect(updated.gym_name).toBe(updatedName);
    expect(updated.grace_days).toBe(2);
    expect(updated.busy_quiet_below_pct).toBe(25);
    expect(updated.busy_busy_above_pct).toBe(75);
  });

  it("GET /api/v1/audit-logs enforces audit.view and supports filtering and pagination", async () => {
    const unauth = await listAuditLogsRoute(
      makeRequest("http://localhost/api/v1/audit-logs")
    );
    expect(unauth.status).toBe(401);

    const forbidden = await listAuditLogsRoute(
      makeRequest("http://localhost/api/v1/audit-logs", { token: memberToken })
    );
    expect(forbidden.status).toBe(403);

    const todayStr = formatDateOnly(getGymTodayDate());
    const logsRes = await listAuditLogsRoute(
      makeRequest(
        `http://localhost/api/v1/audit-logs?entity_type=gym_settings&entity_id=1&actor_id=${ownerUserId.toString()}&from=${todayStr}&to=${todayStr}&page=1&page_size=10`,
        { token: ownerToken }
      )
    );
    expect(logsRes.status).toBe(200);
    const body = await logsRes.json();
    expect(body.data.items.length).toBeGreaterThanOrEqual(1);
    expect(body.data.items[0].action).toBe("settings.updated");
    expect(body.data.items[0].actor.id).toBe(ownerUserId.toString());
    expect(body.data.items[0].before_data).toBeTruthy();
    expect(body.data.items[0].after_data).toBeTruthy();
  });
});
