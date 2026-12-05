import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { signAccessToken } from "@/lib/security/tokens";
import { clearRateLimitStore } from "@/lib/security/rate-limit";
import { getGymTodayDate } from "@/lib/utils/date";
import { POST as resendActivationRoute } from "@/app/api/v1/members/[id]/activation-code/route";
import { GET as getMemberBalanceRoute } from "@/app/api/v1/members/[id]/balance/route";
import { GET as getPaymentReceiptRoute } from "@/app/api/v1/payments/[id]/receipt/route";

const suffix = Math.floor(100000 + Math.random() * 899999);
const recPhone = `+251961${suffix}`;
const unactivatedPhone = `+251962${suffix}`;
const activatedPhone = `+251963${suffix}`;
const disabledPhone = `+251964${suffix}`;
const otherMemberPhone = `+251965${suffix}`;

let recUserId: bigint;
let unactivatedUserId: bigint;
let activatedUserId: bigint;
let disabledUserId: bigint;
let otherMemberUserId: bigint;

let unactivatedMemberId: bigint;
let activatedMemberId: bigint;
let disabledMemberId: bigint;
let otherMemberId: bigint;

let planId: bigint;
let activeMembershipId: bigint;
let cancelledMembershipId: bigint;
let verifiedPaymentId: bigint;

let recToken: string;
let activatedMemberToken: string;
let otherMemberToken: string;

function makeRequest(
  url: string,
  options?: { method?: string; token?: string; ip?: string }
) {
  const headers = new Headers();
  if (options?.token) {
    headers.set("authorization", `Bearer ${options.token}`);
  }
  if (options?.ip) {
    headers.set("x-forwarded-for", options.ip);
  }
  return new NextRequest(url, {
    method: options?.method ?? "GET",
    headers,
  });
}

beforeAll(async () => {
  const recRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "receptionist" },
  });
  const memberRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "member" },
  });

  const recUser = await prisma.users.create({
    data: {
      role_id: recRole.id,
      full_name: "M16 Receptionist",
      phone: recPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-hash",
    },
  });
  recUserId = recUser.id;
  recToken = signAccessToken(recUser.id.toString(), "receptionist").token;

  const unactivatedUser = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "M16 Unactivated",
      phone: unactivatedPhone,
      status: "active",
      activated_at: null,
      password_hash: null,
    },
  });
  unactivatedUserId = unactivatedUser.id;

  const activatedUser = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "M16 Activated",
      phone: activatedPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-hash",
    },
  });
  activatedUserId = activatedUser.id;
  activatedMemberToken = signAccessToken(
    activatedUser.id.toString(),
    "member"
  ).token;

  const disabledUser = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "M16 Disabled",
      phone: disabledPhone,
      status: "disabled",
      activated_at: null,
      password_hash: null,
    },
  });
  disabledUserId = disabledUser.id;

  const otherMemberUser = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "M16 Other Member",
      phone: otherMemberPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-hash",
    },
  });
  otherMemberUserId = otherMemberUser.id;
  otherMemberToken = signAccessToken(
    otherMemberUser.id.toString(),
    "member"
  ).token;

  const future = new Date(Date.now() + 86_400_000);
  const [recSession, activatedSession, otherSession] = await Promise.all([
    prisma.refresh_tokens.create({
      data: { user_id: recUserId, token_hash: crypto.randomUUID(), expires_at: future },
      select: { id: true },
    }),
    prisma.refresh_tokens.create({
      data: { user_id: activatedUserId, token_hash: crypto.randomUUID(), expires_at: future },
      select: { id: true },
    }),
    prisma.refresh_tokens.create({
      data: { user_id: otherMemberUserId, token_hash: crypto.randomUUID(), expires_at: future },
      select: { id: true },
    }),
  ]);
  recToken = signAccessToken(recUserId.toString(), "receptionist", {
    sessionId: recSession.id.toString(),
  }).token;
  activatedMemberToken = signAccessToken(activatedUserId.toString(), "member", {
    sessionId: activatedSession.id.toString(),
  }).token;
  otherMemberToken = signAccessToken(otherMemberUserId.toString(), "member", {
    sessionId: otherSession.id.toString(),
  }).token;

  const mUnactivated = await prisma.members.create({
    data: { user_id: unactivatedUserId, created_by: recUserId },
  });
  unactivatedMemberId = mUnactivated.id;

  const mActivated = await prisma.members.create({
    data: { user_id: activatedUserId, created_by: recUserId },
  });
  activatedMemberId = mActivated.id;

  const mDisabled = await prisma.members.create({
    data: { user_id: disabledUserId, created_by: recUserId },
  });
  disabledMemberId = mDisabled.id;

  const mOther = await prisma.members.create({
    data: { user_id: otherMemberUserId, created_by: recUserId },
  });
  otherMemberId = mOther.id;

  const plan = await prisma.membership_plans.create({
    data: {
      name: `M16 Plan ${suffix}`,
      duration_days: 30,
      price: 1500,
    },
  });
  planId = plan.id;

  const today = getGymTodayDate();
  const endDate = new Date(today.getTime() + 29 * 86_400_000);

  const msActive = await prisma.memberships.create({
    data: {
      member_id: activatedMemberId,
      plan_id: planId,
      plan_name: plan.name,
      duration_days: 30,
      price_charged: 1500,
      prepaid_amount: 0,
      start_date: today,
      end_date: endDate,
      created_by: recUserId,
    },
  });
  activeMembershipId = msActive.id;

  const msCancelled = await prisma.memberships.create({
    data: {
      member_id: activatedMemberId,
      plan_id: planId,
      plan_name: plan.name,
      duration_days: 30,
      price_charged: 900,
      prepaid_amount: 0,
      start_date: new Date(today.getTime() - 60 * 86_400_000),
      end_date: new Date(today.getTime() - 31 * 86_400_000),
      cancelled_at: new Date(),
      cancel_reason: "Test cancelled",
      created_by: recUserId,
    },
  });
  cancelledMembershipId = msCancelled.id;

  const counter1 = await prisma.receipt_counter.update({
    where: { id: 1 },
    data: { last_no: { increment: 1 } },
  });
  const pVerified = await prisma.payments.create({
    data: {
      receipt_no: counter1.last_no,
      member_id: activatedMemberId,
      membership_id: activeMembershipId,
      payment_type: "membership",
      method: "cash",
      status: "verified",
      amount: 500,
      recorded_by: recUserId,
      verified_by: recUserId,
      verified_at: new Date(),
    },
  });
  verifiedPaymentId = pVerified.id;

  const counter2 = await prisma.receipt_counter.update({
    where: { id: 1 },
    data: { last_no: { increment: 1 } },
  });
  await prisma.payments.create({
    data: {
      receipt_no: counter2.last_no,
      member_id: activatedMemberId,
      membership_id: activeMembershipId,
      payment_type: "membership",
      method: "bank_transfer",
      status: "pending",
      amount: 300,
      reference_no: `M16-REF-${suffix}`,
      recorded_by: recUserId,
    },
  });
});

afterAll(async () => {
  clearRateLimitStore();

  // Note: payments and audit_logs are append-only in PostgreSQL (forbid_delete triggers).
  // Remove only test rows that do not violate append-only FK constraints.
  await prisma.memberships.deleteMany({
    where: { id: cancelledMembershipId },
  });
  await prisma.auth_codes.deleteMany({
    where: {
      user_id: {
        in: [
          recUserId,
          unactivatedUserId,
          activatedUserId,
          disabledUserId,
          otherMemberUserId,
        ],
      },
    },
  });
  await prisma.members.deleteMany({
    where: {
      id: {
        in: [unactivatedMemberId, disabledMemberId, otherMemberId],
      },
    },
  });
  await prisma.refresh_tokens.deleteMany({
    where: {
      user_id: {
        in: [
          recUserId,
          unactivatedUserId,
          activatedUserId,
          disabledUserId,
          otherMemberUserId,
        ],
      },
    },
  });

  for (const uid of [
    otherMemberUserId,
    disabledUserId,
    activatedUserId,
    unactivatedUserId,
    recUserId,
  ]) {
    try {
      await prisma.users.deleteMany({ where: { id: uid } });
    } catch {
      // Ignore FK constraint when user is referenced by append-only audit_logs or payments
    }
  }
});

describe("Module 16: Member extras & Payment receipt PDF integration tests", () => {
  it("POST /api/v1/members/{id}/activation-code enforces permissions, eligibility, persistence, and rate limiting", async () => {
    clearRateLimitStore();
    const idStr = unactivatedMemberId.toString();

    const unauth = await resendActivationRoute(
      makeRequest(`http://localhost/api/v1/members/${idStr}/activation-code`, {
        method: "POST",
      }),
      { params: Promise.resolve({ id: idStr }) }
    );
    expect(unauth.status).toBe(401);

    const forbidden = await resendActivationRoute(
      makeRequest(`http://localhost/api/v1/members/${idStr}/activation-code`, {
        method: "POST",
        token: activatedMemberToken,
      }),
      { params: Promise.resolve({ id: idStr }) }
    );
    expect(forbidden.status).toBe(403);

    const notFound = await resendActivationRoute(
      makeRequest("http://localhost/api/v1/members/999999999/activation-code", {
        method: "POST",
        token: recToken,
        ip: "10.16.0.1",
      }),
      { params: Promise.resolve({ id: "999999999" }) }
    );
    expect(notFound.status).toBe(404);

    const disabledRes = await resendActivationRoute(
      makeRequest(
        `http://localhost/api/v1/members/${disabledMemberId.toString()}/activation-code`,
        { method: "POST", token: recToken, ip: "10.16.0.1" }
      ),
      { params: Promise.resolve({ id: disabledMemberId.toString() }) }
    );
    expect(disabledRes.status).toBe(403);

    const alreadyActivatedRes = await resendActivationRoute(
      makeRequest(
        `http://localhost/api/v1/members/${activatedMemberId.toString()}/activation-code`,
        { method: "POST", token: recToken, ip: "10.16.0.1" }
      ),
      { params: Promise.resolve({ id: activatedMemberId.toString() }) }
    );
    expect(alreadyActivatedRes.status).toBe(409);

    const okRes = await resendActivationRoute(
      makeRequest(`http://localhost/api/v1/members/${idStr}/activation-code`, {
        method: "POST",
        token: recToken,
        ip: "10.16.0.2",
      }),
      { params: Promise.resolve({ id: idStr }) }
    );
    expect(okRes.status).toBe(202);

    const codes = await prisma.auth_codes.findMany({
      where: { user_id: unactivatedUserId, purpose: "activation" },
    });
    expect(codes).toHaveLength(1);
    expect(codes[0]?.consumed_at).toBeNull();

    // 4 more calls reach limit (5/15min), 6th returns 429
    for (let i = 0; i < 4; i++) {
      const r = await resendActivationRoute(
        makeRequest(`http://localhost/api/v1/members/${idStr}/activation-code`, {
          method: "POST",
          token: recToken,
          ip: "10.16.0.2",
        }),
        { params: Promise.resolve({ id: idStr }) }
      );
      expect(r.status).toBe(202);
    }
    const limited = await resendActivationRoute(
      makeRequest(`http://localhost/api/v1/members/${idStr}/activation-code`, {
        method: "POST",
        token: recToken,
        ip: "10.16.0.2",
      }),
      { params: Promise.resolve({ id: idStr }) }
    );
    expect(limited.status).toBe(429);
  });

  it("GET /api/v1/members/{id}/balance enforces permissions, returns 404, excludes cancelled memberships, and computes exact ETB totals", async () => {
    const idStr = activatedMemberId.toString();

    const unauth = await getMemberBalanceRoute(
      makeRequest(`http://localhost/api/v1/members/${idStr}/balance`),
      { params: Promise.resolve({ id: idStr }) }
    );
    expect(unauth.status).toBe(401);

    const forbidden = await getMemberBalanceRoute(
      makeRequest(`http://localhost/api/v1/members/${idStr}/balance`, {
        token: activatedMemberToken,
      }),
      { params: Promise.resolve({ id: idStr }) }
    );
    expect(forbidden.status).toBe(403);

    const notFound = await getMemberBalanceRoute(
      makeRequest("http://localhost/api/v1/members/999999999/balance", {
        token: recToken,
      }),
      { params: Promise.resolve({ id: "999999999" }) }
    );
    expect(notFound.status).toBe(404);

    const res = await getMemberBalanceRoute(
      makeRequest(`http://localhost/api/v1/members/${idStr}/balance`, {
        token: recToken,
      }),
      { params: Promise.resolve({ id: idStr }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.memberships).toHaveLength(1);
    expect(body.data.memberships[0].id).toBe(activeMembershipId.toString());
    expect(body.data.memberships[0].balance.collected).toBe("500.00");
    expect(body.data.memberships[0].balance.awaiting_verification).toBe("300.00");
    expect(body.data.memberships[0].balance.outstanding).toBe("1000.00");
    expect(body.data.memberships[0].balance.not_yet_paid).toBe("700.00");
    expect(body.data.total_outstanding).toBe("1000.00");
    expect(body.data.total_awaiting_verification).toBe("300.00");

    // Member isolation: otherMemberId has 0 memberships and 0.00 totals
    const otherRes = await getMemberBalanceRoute(
      makeRequest(
        `http://localhost/api/v1/members/${otherMemberId.toString()}/balance`,
        { token: recToken }
      ),
      { params: Promise.resolve({ id: otherMemberId.toString() }) }
    );
    expect(otherRes.status).toBe(200);
    const otherBody = await otherRes.json();
    expect(otherBody.data.memberships).toEqual([]);
    expect(otherBody.data.total_outstanding).toBe("0.00");
    expect(otherBody.data.total_awaiting_verification).toBe("0.00");
  });

  it("GET /api/v1/payments/{id}/receipt returns application/pdf for staff and owning member, and 403 for other members", async () => {
    const idStr = verifiedPaymentId.toString();

    const unauth = await getPaymentReceiptRoute(
      makeRequest(`http://localhost/api/v1/payments/${idStr}/receipt`),
      { params: Promise.resolve({ id: idStr }) }
    );
    expect(unauth.status).toBe(401);

    const notFound = await getPaymentReceiptRoute(
      makeRequest("http://localhost/api/v1/payments/999999999/receipt", {
        token: recToken,
      }),
      { params: Promise.resolve({ id: "999999999" }) }
    );
    expect(notFound.status).toBe(404);

    const otherForbidden = await getPaymentReceiptRoute(
      makeRequest(`http://localhost/api/v1/payments/${idStr}/receipt`, {
        token: otherMemberToken,
      }),
      { params: Promise.resolve({ id: idStr }) }
    );
    expect(otherForbidden.status).toBe(403);

    const staffRes = await getPaymentReceiptRoute(
      makeRequest(`http://localhost/api/v1/payments/${idStr}/receipt`, {
        token: recToken,
      }),
      { params: Promise.resolve({ id: idStr }) }
    );
    expect(staffRes.status).toBe(200);
    expect(staffRes.headers.get("content-type")).toBe("application/pdf");
    expect(staffRes.headers.get("cache-control")).toBe("no-store");
    expect(staffRes.headers.get("content-disposition")).toMatch(
      /^attachment; filename="receipt-\d+\.pdf"$/
    );
    const staffBytes = new Uint8Array(await staffRes.arrayBuffer());
    expect(Buffer.from(staffBytes.subarray(0, 5)).toString("ascii")).toBe(
      "%PDF-"
    );

    const ownerRes = await getPaymentReceiptRoute(
      makeRequest(`http://localhost/api/v1/payments/${idStr}/receipt`, {
        token: activatedMemberToken,
      }),
      { params: Promise.resolve({ id: idStr }) }
    );
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.headers.get("content-type")).toBe("application/pdf");
    const ownerBytes = new Uint8Array(await ownerRes.arrayBuffer());
    expect(Buffer.from(ownerBytes.subarray(0, 5)).toString("ascii")).toBe(
      "%PDF-"
    );
  });
});
