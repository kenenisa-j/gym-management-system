import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { AuthContext, requirePermission } from "@/lib/auth/guards";
import { signAccessToken } from "@/lib/security/tokens";
import {
  createRefund,
  getPaymentById,
  getPaymentReceipt,
  listOwnPayments,
  listOwnRefunds,
  listPayments,
  recordPayment,
  verifyPayment,
  voidPayment,
} from "@/services/payments.service";

const suffix = Math.floor(100000 + Math.random() * 899999);
const ownerPhone = `+251944${suffix}`;
const recPhone = `+251943${suffix}`;
const m1Phone = `+251942${suffix}`;
const m2Phone = `+251941${suffix}`;
const uniqueRef = `TB-TEST-${Date.now()}`;
const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };

let ownerActor: AuthContext;
let receptionistActor: AuthContext;
let recToken: string;
let member1Actor: AuthContext;
let member2Actor: AuthContext;
let member1Id: bigint;
let membershipId: bigint;

beforeAll(async () => {
  const ownerRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "owner" },
    include: { role_permissions: { include: { permissions: true } } },
  });
  const recRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "receptionist" },
    include: { role_permissions: { include: { permissions: true } } },
  });
  const memberRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "member" },
  });

  const ownerUser = await prisma.users.create({
    data: {
      role_id: ownerRole.id,
      full_name: "Pay Test Owner",
      phone: ownerPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  ownerActor = {
    userId: ownerUser.id,
    role: "owner",
    permissions: new Set(ownerRole.role_permissions.map((rp) => rp.permissions.code)),
    fullName: ownerUser.full_name,
    preferredLanguage: "en",
  };

  const recUser = await prisma.users.create({
    data: {
      role_id: recRole.id,
      full_name: "Pay Test Receptionist",
      phone: recPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  const recSession = await prisma.refresh_tokens.create({
    data: {
      user_id: recUser.id,
      token_hash: `test-pay-rec-${Date.now()}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  recToken = signAccessToken(recUser.id.toString(), "receptionist", {
    sessionId: recSession.id.toString(),
  }).token;
  receptionistActor = {
    userId: recUser.id,
    role: "receptionist",
    permissions: new Set(recRole.role_permissions.map((rp) => rp.permissions.code)),
    fullName: recUser.full_name,
    preferredLanguage: "en",
  };

  const u1 = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "Pay Member One",
      phone: m1Phone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  const m1 = await prisma.members.create({ data: { user_id: u1.id } });
  member1Id = m1.id;
  member1Actor = {
    userId: u1.id,
    role: "member",
    permissions: new Set(),
    fullName: u1.full_name,
    preferredLanguage: "en",
  };

  const u2 = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "Pay Member Two",
      phone: m2Phone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  await prisma.members.create({ data: { user_id: u2.id } });
  member2Actor = {
    userId: u2.id,
    role: "member",
    permissions: new Set(),
    fullName: u2.full_name,
    preferredLanguage: "en",
  };

  const plan = await prisma.membership_plans.create({
    data: {
      name: `Pay Test Plan ${Date.now()}`,
      duration_days: 30,
      price: 1500,
      is_active: true,
    },
  });

  const ms = await prisma.memberships.create({
    data: {
      member_id: member1Id,
      plan_id: plan.id,
      plan_name: plan.name,
      duration_days: 30,
      price_charged: 1500,
      start_date: new Date("2026-01-01T00:00:00Z"),
      end_date: new Date("2026-01-30T00:00:00Z"),
      created_by: ownerUser.id,
    },
  });
  membershipId = ms.id;
});

afterAll(async () => {
  // Note: payments and refunds are append-only in PostgreSQL (forbid_delete triggers).
  await prisma.$disconnect();
});

describe("Payments & Refunds integration (PostgreSQL)", () => {
  let cashPaymentId: bigint;
  let telebirrPaymentId: bigint;

  it("records a partial cash payment, verifies it, and updates v_membership_balance", async () => {
    const pay = await recordPayment(
      {
        memberId: member1Id.toString(),
        membershipId: membershipId.toString(),
        paymentType: "membership",
        method: "cash",
        amount: "500.00",
        verifyImmediately: false,
      },
      receptionistActor,
      meta
    );
    cashPaymentId = BigInt(pay.id);
    expect(pay.status).toBe("pending");
    expect(Number(pay.receiptNo)).toBeGreaterThan(0);

    const verified = await verifyPayment(cashPaymentId, ownerActor, meta);
    expect(verified.status).toBe("verified");

    const bal = await prisma.v_membership_balance.findFirstOrThrow({
      where: { membership_id: membershipId },
    });
    expect(bal.collected?.toFixed(2)).toBe("500.00");
    expect(bal.outstanding?.toFixed(2)).toBe("1000.00");
  });

  it("prevents duplicate transfer references and over-allocation", async () => {
    const tb = await recordPayment(
      {
        memberId: member1Id.toString(),
        membershipId: membershipId.toString(),
        paymentType: "membership",
        method: "telebirr",
        amount: "400.00",
        referenceNo: uniqueRef,
        verifyImmediately: false,
      },
      receptionistActor,
      meta
    );
    telebirrPaymentId = BigInt(tb.id);
    expect(tb.status).toBe("pending");

    // Duplicate referenceNo with same method must fail
    await expect(
      recordPayment(
        {
          memberId: member1Id.toString(),
          membershipId: membershipId.toString(),
          paymentType: "membership",
          method: "telebirr",
          amount: "100.00",
          referenceNo: uniqueRef,
          verifyImmediately: false,
        },
        receptionistActor,
        meta
      )
    ).rejects.toThrow(/already exists/i);

    // Remaining unpaid balance is 1500 - 500 - 400 = 600.00; 700.00 must be rejected
    await expect(
      recordPayment(
        {
          memberId: member1Id.toString(),
          membershipId: membershipId.toString(),
          paymentType: "membership",
          method: "cash",
          amount: "700.00",
          verifyImmediately: false,
        },
        receptionistActor,
        meta
      )
    ).rejects.toThrow(/exceeds remaining membership balance/i);
  });

  it("voids a pending payment and allows re-recording the reference", async () => {
    const voided = await voidPayment(
      telebirrPaymentId,
      { reason: "Entered wrong amount" },
      ownerActor,
      meta
    );
    expect(voided.status).toBe("voided");

    // Re-recording the same reference after voiding is allowed
    const reRecorded = await recordPayment(
      {
        memberId: member1Id.toString(),
        membershipId: membershipId.toString(),
        paymentType: "membership",
        method: "telebirr",
        amount: "400.00",
        referenceNo: uniqueRef,
        verifyImmediately: false,
      },
      receptionistActor,
      meta
    );
    expect(reRecorded.status).toBe("pending");
  });

  it("processes partial and full refunds while blocking excessive refunds and voiding", async () => {
    const r1 = await createRefund(
      {
        paymentId: cashPaymentId.toString(),
        amount: "100.00",
        reason: "Partial adjustment",
      },
      ownerActor,
      meta
    );
    expect(r1.amount).toBe("100.00");

    // Remaining refundable = 400.00; requesting 450.00 must fail
    await expect(
      createRefund(
        {
          paymentId: cashPaymentId.toString(),
          amount: "450.00",
          reason: "Too much",
        },
        ownerActor,
        meta
      )
    ).rejects.toThrow(/exceeds remaining refundable amount/i);

    // Refund remaining 400.00
    const r2 = await createRefund(
      {
        paymentId: cashPaymentId.toString(),
        amount: "400.00",
        reason: "Remaining refund",
      },
      ownerActor,
      meta
    );
    expect(r2.amount).toBe("400.00");

    // A payment with refunds cannot be voided
    await expect(
      voidPayment(cashPaymentId, { reason: "Try void" }, ownerActor, meta)
    ).rejects.toThrow(/refunds cannot be voided/i);
  });

  it("enforces member isolation, receipt access, permissions, and audit logs", async () => {
    const recReq = new NextRequest("http://localhost:3000/api/v1/refunds", {
      headers: { authorization: `Bearer ${recToken}` },
    });
    await expect(requirePermission(recReq, "payments.refund")).rejects.toThrow(
      /permission/i
    );

    const ownPayments = await listOwnPayments(member1Actor);
    expect(ownPayments.length).toBeGreaterThanOrEqual(2);

    const ownRefunds = await listOwnRefunds(member1Actor);
    expect(ownRefunds.length).toBe(2);

    const receipt = await getPaymentReceipt(cashPaymentId, member1Actor);
    expect(receipt.payment.id).toBe(cashPaymentId.toString());

    await expect(getPaymentById(cashPaymentId, member2Actor)).rejects.toThrow(
      /permission/i
    );

    const auditCount = await prisma.audit_logs.count({
      where: {
        entity_id: cashPaymentId.toString(),
        entity_type: "payment",
      },
    });
    expect(auditCount).toBeGreaterThanOrEqual(2);
  });

  it("handles oversized numeric search without int64 overflow and excludes non-membership payments from membership balance", async () => {
    const searchRes = await listPayments({
      page: 1,
      limit: 10,
      sortBy: "paidAt",
      sortOrder: "desc",
      search: "99999999999999999999999",
    });
    expect(searchRes.items).toEqual([]);

    const plan = await prisma.membership_plans.create({
      data: {
        name: `Pay Integrity Plan ${Date.now()}`,
        duration_days: 30,
        price: 1000,
        is_active: true,
      },
    });
    const ms = await prisma.memberships.create({
      data: {
        member_id: member1Id,
        plan_id: plan.id,
        plan_name: plan.name,
        duration_days: 30,
        price_charged: 1000,
        start_date: new Date("2026-04-01T00:00:00Z"),
        end_date: new Date("2026-04-30T00:00:00Z"),
        created_by: ownerActor.userId,
      },
    });

    // A non-membership ('other') payment linked to membershipId must not reduce membership balance
    await recordPayment(
      {
        memberId: member1Id.toString(),
        membershipId: ms.id.toString(),
        paymentType: "other",
        method: "cash",
        amount: "500.00",
        note: "Locker rental",
        verifyImmediately: true,
      },
      ownerActor,
      meta
    );

    // Full 1000.00 membership payment must still be allowed
    const fullPay = await recordPayment(
      {
        memberId: member1Id.toString(),
        membershipId: ms.id.toString(),
        paymentType: "membership",
        method: "cash",
        amount: "1000.00",
        verifyImmediately: true,
      },
      ownerActor,
      meta
    );
    expect(fullPay.amount).toBe("1000.00");
  });

  it("prevents concurrent payment over-allocation, concurrent verify/void races, and concurrent over-refunds", async () => {
    const plan = await prisma.membership_plans.create({
      data: {
        name: `Pay Concurrency Plan ${Date.now()}`,
        duration_days: 30,
        price: 1000,
        is_active: true,
      },
    });
    const ms = await prisma.memberships.create({
      data: {
        member_id: member1Id,
        plan_id: plan.id,
        plan_name: plan.name,
        duration_days: 30,
        price_charged: 1000,
        start_date: new Date("2026-06-01T00:00:00Z"),
        end_date: new Date("2026-06-30T00:00:00Z"),
        created_by: ownerActor.userId,
      },
    });

    // Two concurrent 600.00 payments against a 1000.00 membership: only 1 may succeed
    const [p1, p2] = await Promise.allSettled([
      recordPayment(
        {
          memberId: member1Id.toString(),
          membershipId: ms.id.toString(),
          paymentType: "membership",
          method: "cash",
          amount: "600.00",
          verifyImmediately: false,
        },
        receptionistActor,
        meta
      ),
      recordPayment(
        {
          memberId: member1Id.toString(),
          membershipId: ms.id.toString(),
          paymentType: "membership",
          method: "cash",
          amount: "600.00",
          verifyImmediately: false,
        },
        receptionistActor,
        meta
      ),
    ]);

    const pFulfilled = [p1, p2].filter((r) => r.status === "fulfilled");
    const pRejected = [p1, p2].filter((r) => r.status === "rejected");
    expect(pFulfilled.length).toBe(1);
    expect(pRejected.length).toBe(1);

    const winningPaymentId = BigInt(
      (pFulfilled[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof recordPayment>>>).value.id
    );

    // Concurrent verify + void on the same pending payment: 1 succeeds, 1 gets 409 ConflictError (never 500)
    const [v1, v2] = await Promise.allSettled([
      verifyPayment(winningPaymentId, ownerActor, meta),
      voidPayment(winningPaymentId, { reason: "Race void" }, ownerActor, meta),
    ]);
    const vFulfilled = [v1, v2].filter((r) => r.status === "fulfilled");
    const vRejected = [v1, v2].filter((r) => r.status === "rejected");
    expect(vFulfilled.length).toBe(1);
    expect(vRejected.length).toBe(1);
    expect((vRejected[0] as PromiseRejectedResult).reason).toMatchObject({
      statusCode: 409,
    });

    // Concurrent verify + verify on another pending payment: 1 succeeds, 1 gets 409 ConflictError
    const pendingForDoubleVerify = await recordPayment(
      {
        memberId: member1Id.toString(),
        membershipId: ms.id.toString(),
        paymentType: "membership",
        method: "cash",
        amount: "200.00",
        verifyImmediately: false,
      },
      receptionistActor,
      meta
    );
    const dvId = BigInt(pendingForDoubleVerify.id);
    const [dv1, dv2] = await Promise.allSettled([
      verifyPayment(dvId, ownerActor, meta),
      verifyPayment(dvId, ownerActor, meta),
    ]);
    const dvFulfilled = [dv1, dv2].filter((r) => r.status === "fulfilled");
    const dvRejected = [dv1, dv2].filter((r) => r.status === "rejected");
    expect(dvFulfilled.length).toBe(1);
    expect(dvRejected.length).toBe(1);
    expect((dvRejected[0] as PromiseRejectedResult).reason).toMatchObject({
      statusCode: 409,
    });

    // Record & verify a 500.00 payment on a new membership for concurrent refund test
    const ms2 = await prisma.memberships.create({
      data: {
        member_id: member1Id,
        plan_id: plan.id,
        plan_name: plan.name,
        duration_days: 30,
        price_charged: 1000,
        start_date: new Date("2026-08-01T00:00:00Z"),
        end_date: new Date("2026-08-30T00:00:00Z"),
        created_by: ownerActor.userId,
      },
    });
    const verifiedPay = await recordPayment(
      {
        memberId: member1Id.toString(),
        membershipId: ms2.id.toString(),
        paymentType: "membership",
        method: "cash",
        amount: "500.00",
        verifyImmediately: true,
      },
      ownerActor,
      meta
    );

    // Two concurrent 300.00 refunds on a 500.00 payment: 1 succeeds, 1 gets 400 ValidationError (never 500)
    const [rf1, rf2] = await Promise.allSettled([
      createRefund(
        { paymentId: verifiedPay.id, amount: "300.00", reason: "Refund A" },
        ownerActor,
        meta
      ),
      createRefund(
        { paymentId: verifiedPay.id, amount: "300.00", reason: "Refund B" },
        ownerActor,
        meta
      ),
    ]);
    const rfFulfilled = [rf1, rf2].filter((r) => r.status === "fulfilled");
    const rfRejected = [rf1, rf2].filter((r) => r.status === "rejected");
    expect(rfFulfilled.length).toBe(1);
    expect(rfRejected.length).toBe(1);
    expect((rfRejected[0] as PromiseRejectedResult).reason).toMatchObject({
      statusCode: 400,
    });
  });
});
