import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { signAccessToken } from "@/lib/security/tokens";
import { formatDateOnly, getGymTodayDate } from "@/lib/utils/date";
import { REPORT_NAMES } from "@/validators/reports";
import { GET as dashboardSummaryRoute } from "@/app/api/v1/dashboard/summary/route";
import { GET as runReportRoute } from "@/app/api/v1/reports/[report]/route";

const suffix = Math.floor(100000 + Math.random() * 899999);
const ownerPhone = `+251931${suffix}`;
const adminPhone = `+251932${suffix}`;
const recPhone = `+251933${suffix}`;
const memberPhone = `+251934${suffix}`;

let ownerUserId: bigint;
let adminUserId: bigint;
let recUserId: bigint;
let memberUserId: bigint;

let ownerToken: string;
let adminToken: string;
let recToken: string;
let memberToken: string;

let memberId: bigint;
let planId: bigint;
let membershipId: bigint;
let paymentId: bigint;
let refundId: bigint;
let expenseId: bigint;
let attendanceId: bigint;
let sessionId: bigint;
let measurementId: bigint;

function definedIds(ids: Array<bigint | undefined>): bigint[] {
  return ids.filter((id): id is bigint => id !== undefined);
}

function makeRequest(path: string, token?: string): NextRequest {
  const headers = new Headers();
  if (token) {
    headers.set("authorization", `Bearer ${token}`);
  }
  return new NextRequest(`http://localhost:3000${path}`, {
    method: "GET",
    headers,
  });
}

beforeAll(async () => {
  const [ownerRole, adminRole, recRole, memberRole] = await Promise.all([
    prisma.roles.findUniqueOrThrow({ where: { code: "owner" } }),
    prisma.roles.findUniqueOrThrow({ where: { code: "admin" } }),
    prisma.roles.findUniqueOrThrow({ where: { code: "receptionist" } }),
    prisma.roles.findUniqueOrThrow({ where: { code: "member" } }),
  ]);

  const ownerUser = await prisma.users.create({
    data: {
      role_id: ownerRole.id,
      full_name: "Rep Test Owner",
      phone: ownerPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  ownerUserId = ownerUser.id;
  const ownerSession = await prisma.refresh_tokens.create({
    data: {
      user_id: ownerUser.id,
      token_hash: `rep-owner-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  ownerToken = signAccessToken(ownerUser.id.toString(), "owner", {
    sessionId: ownerSession.id.toString(),
  }).token;

  const adminUser = await prisma.users.create({
    data: {
      role_id: adminRole.id,
      full_name: "Rep Test Admin",
      phone: adminPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  adminUserId = adminUser.id;
  const adminSession = await prisma.refresh_tokens.create({
    data: {
      user_id: adminUser.id,
      token_hash: `rep-admin-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  adminToken = signAccessToken(adminUser.id.toString(), "admin", {
    sessionId: adminSession.id.toString(),
  }).token;

  const recUser = await prisma.users.create({
    data: {
      role_id: recRole.id,
      full_name: "Rep Test Receptionist",
      phone: recPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  recUserId = recUser.id;
  const recSession = await prisma.refresh_tokens.create({
    data: {
      user_id: recUser.id,
      token_hash: `rep-rec-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  recToken = signAccessToken(recUser.id.toString(), "receptionist", {
    sessionId: recSession.id.toString(),
  }).token;

  const mUser = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "Rep Test Member",
      phone: memberPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  memberUserId = mUser.id;
  const memSession = await prisma.refresh_tokens.create({
    data: {
      user_id: mUser.id,
      token_hash: `rep-mem-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  memberToken = signAccessToken(mUser.id.toString(), "member", {
    sessionId: memSession.id.toString(),
  }).token;

  const gymToday = getGymTodayDate();

  const member = await prisma.members.create({
    data: {
      user_id: mUser.id,
      registered_on: gymToday,
      created_by: ownerUser.id,
    },
  });
  memberId = member.id;

  const plan = await prisma.membership_plans.create({
    data: {
      name: `Rep Test Plan ${suffix}`,
      duration_days: 30,
      price: 1500,
    },
  });
  planId = plan.id;

  const ms = await prisma.memberships.create({
    data: {
      member_id: memberId,
      plan_id: planId,
      plan_name: plan.name,
      duration_days: 30,
      price_charged: 1500,
      start_date: gymToday,
      end_date: gymToday,
      created_by: ownerUserId,
    },
  });
  membershipId = ms.id;

  const pay = await prisma.payments.create({
    data: {
      // Trigger `payments_receipt` overwrites this placeholder with gapless receipt_no
      receipt_no: BigInt(0),
      member_id: memberId,
      membership_id: membershipId,
      payment_type: "membership",
      method: "cash",
      amount: 1000,
      status: "verified",
      recorded_by: ownerUserId,
      verified_by: ownerUserId,
      verified_at: new Date(),
    },
  });
  paymentId = pay.id;

  const ref = await prisma.refunds.create({
    data: {
      payment_id: paymentId,
      amount: 200,
      reason: "Partial adjustment",
      approved_by: ownerUserId,
    },
  });
  refundId = ref.id;

  const exp = await prisma.expenses.create({
    data: {
      category: "electricity",
      spent_on: gymToday,
      description: "Monthly power",
      amount: 150,
      recorded_by: ownerUserId,
    },
  });
  expenseId = exp.id;

  const att = await prisma.attendance.create({
    data: {
      member_id: memberId,
      membership_id: membershipId,
      local_date: gymToday,
      check_in_method: "manual",
      recorded_by: ownerUserId,
    },
  });
  attendanceId = att.id;

  const ws = await prisma.workout_sessions.create({
    data: {
      client_id: randomUUID(),
      member_id: memberId,
      session_date: gymToday,
      started_at: new Date(Date.now() - 1800_000),
      finished_at: new Date(),
      status: "completed",
    },
  });
  sessionId = ws.id;

  const bm = await prisma.body_measurements.create({
    data: {
      member_id: memberId,
      measured_on: gymToday,
      weight_kg: 72.5,
      body_fat_pct: 15.0,
      recorded_by: ownerUserId,
    },
  });
  measurementId = bm.id;
});

afterAll(async () => {
  const allUserIds = definedIds([ownerUserId, adminUserId, recUserId, memberUserId]);

  if (measurementId !== undefined) {
    await prisma.body_measurements.deleteMany({ where: { id: measurementId } });
  }
  if (sessionId !== undefined) {
    await prisma.workout_sessions.deleteMany({ where: { id: sessionId } });
  }
  if (attendanceId !== undefined) {
    await prisma.attendance.deleteMany({ where: { id: attendanceId } });
  }
  if (expenseId !== undefined) {
    await prisma.expenses.deleteMany({ where: { id: expenseId } });
  }
  try {
    if (refundId !== undefined) {
      await prisma.refunds.deleteMany({ where: { id: refundId } });
    }
    if (paymentId !== undefined) {
      await prisma.payments.deleteMany({ where: { id: paymentId } });
    }
    if (membershipId !== undefined) {
      await prisma.memberships.deleteMany({ where: { id: membershipId } });
    }
    if (planId !== undefined) {
      await prisma.membership_plans.deleteMany({ where: { id: planId } });
    }
    if (memberId !== undefined) {
      await prisma.members.deleteMany({ where: { id: memberId } });
    }
  } catch {
    // payments and refunds are append-only in PostgreSQL (forbid_delete triggers)
  }
  if (allUserIds.length > 0) {
    await prisma.refresh_tokens.deleteMany({
      where: { user_id: { in: allUserIds } },
    });
    try {
      await prisma.users.deleteMany({ where: { id: { in: allUserIds } } });
    } catch {
      // audit_logs has forbid_delete and NO ACTION FK to users
    }
  }
});

describe("Module 13 — Dashboard & Reports (integration)", () => {
  it("enforces authentication and permission filtering on GET /dashboard/summary", async () => {
    expect(
      (await dashboardSummaryRoute(makeRequest("/api/v1/dashboard/summary"))).status
    ).toBe(401);

    expect(
      (
        await dashboardSummaryRoute(
          makeRequest("/api/v1/dashboard/summary", memberToken)
        )
      ).status
    ).toBe(403);

    // Owner sees members, attendance, and money
    const ownerRes = await dashboardSummaryRoute(
      makeRequest("/api/v1/dashboard/summary", ownerToken)
    );
    expect(ownerRes.status).toBe(200);
    const ownerJson = await ownerRes.json();
    expect(ownerJson.data.members.total).toBeGreaterThanOrEqual(1);
    expect(ownerJson.data.attendance.checkins_today).toBeGreaterThanOrEqual(1);
    expect(ownerJson.data.money).toBeDefined();
    expect(Number(ownerJson.data.money.month_revenue)).toBeGreaterThanOrEqual(1000);

    // Admin has members.read & attendance.view, NOT finance.view -> money omitted
    const adminRes = await dashboardSummaryRoute(
      makeRequest("/api/v1/dashboard/summary", adminToken)
    );
    expect(adminRes.status).toBe(200);
    const adminJson = await adminRes.json();
    expect(adminJson.data.members).toBeDefined();
    expect(adminJson.data.attendance).toBeDefined();
    expect(adminJson.data.money).toBeUndefined();
    expect(adminJson.data.recent_payments).toBeUndefined();
  });

  it("runs all 11 report types, enforces permissions, and handles empty datasets", async () => {
    const todayStr = formatDateOnly(getGymTodayDate());

    // Receptionist lacks reports.view -> 403
    expect(
      (
        await runReportRoute(
          makeRequest("/api/v1/reports/revenue", recToken),
          { params: Promise.resolve({ report: "revenue" }) }
        )
      ).status
    ).toBe(403);

    // Unknown report -> 404; invalid date range -> 400
    expect(
      (
        await runReportRoute(
          makeRequest("/api/v1/reports/does-not-exist", ownerToken),
          { params: Promise.resolve({ report: "does-not-exist" }) }
        )
      ).status
    ).toBe(404);

    expect(
      (
        await runReportRoute(
          makeRequest(
            "/api/v1/reports/revenue?from=2026-12-10&to=2026-12-01",
            ownerToken
          ),
          { params: Promise.resolve({ report: "revenue" }) }
        )
      ).status
    ).toBe(400);

    // Admin with reports.view can run financial and operational reports
    for (const reportName of REPORT_NAMES) {
      const res = await runReportRoute(
        makeRequest(
          `/api/v1/reports/${reportName}?from=${todayStr}&to=${todayStr}`,
          adminToken
        ),
        { params: Promise.resolve({ report: reportName }) }
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.name).toBe(reportName);
      expect(Array.isArray(json.data.columns)).toBe(true);
      expect(Array.isArray(json.data.rows)).toBe(true);
    }

    // Empty date window returns empty rows without error
    const emptyRes = await runReportRoute(
      makeRequest(
        "/api/v1/reports/revenue?from=2020-01-01&to=2020-01-02",
        ownerToken
      ),
      { params: Promise.resolve({ report: "revenue" }) }
    );
    expect(emptyRes.status).toBe(200);
    const emptyJson = await emptyRes.json();
    expect(emptyJson.data.rows).toHaveLength(0);
    expect(emptyJson.data.totals.net_revenue_etb).toBe("0.00");
  });

  it("exports reports in CSV, XLSX, and PDF formats", async () => {
    const todayStr = formatDateOnly(getGymTodayDate());

    const csvRes = await runReportRoute(
      makeRequest(
        `/api/v1/reports/revenue?from=${todayStr}&to=${todayStr}&format=csv`,
        ownerToken
      ),
      { params: Promise.resolve({ report: "revenue" }) }
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");
    expect(csvRes.headers.get("content-disposition")).toContain(".csv");
    const csvText = await csvRes.text();
    expect(csvText).toContain("day,payment_count,gross_revenue_etb");

    const xlsxRes = await runReportRoute(
      makeRequest(
        `/api/v1/reports/revenue?from=${todayStr}&to=${todayStr}&format=xlsx`,
        ownerToken
      ),
      { params: Promise.resolve({ report: "revenue" }) }
    );
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers.get("content-type")).toContain("spreadsheetml.sheet");
    const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
    expect(xlsxBuf.subarray(0, 2).toString("utf8")).toBe("PK");

    const pdfRes = await runReportRoute(
      makeRequest(
        `/api/v1/reports/revenue?from=${todayStr}&to=${todayStr}&format=pdf`,
        ownerToken
      ),
      { params: Promise.resolve({ report: "revenue" }) }
    );
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get("content-type")).toContain("application/pdf");
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    expect(pdfBuf.subarray(0, 5).toString("utf8")).toBe("%PDF-");
  });
});
