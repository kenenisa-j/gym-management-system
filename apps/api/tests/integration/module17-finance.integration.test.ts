import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { signAccessToken } from "@/lib/security/tokens";
import { parseDateOnly } from "@/lib/utils/date";
import { fromCents, toCents } from "@/lib/utils/money";
import { GET as listExpensesRoute, POST as createExpenseRoute } from "@/app/api/v1/expenses/route";
import { PATCH as updateExpenseRoute } from "@/app/api/v1/expenses/[id]/route";
import { POST as voidExpenseRoute } from "@/app/api/v1/expenses/[id]/void/route";
import { GET as financeSummaryRoute } from "@/app/api/v1/finance/summary/route";
import { GET as financeMonthlyRoute } from "@/app/api/v1/finance/monthly/route";
import { GET as financeOutstandingRoute } from "@/app/api/v1/finance/outstanding/route";

const suffix = Math.floor(100000 + Math.random() * 899999);
const ownerPhone = `+251971${suffix}`;
const memberPhone = `+251972${suffix}`;

let ownerUserId: bigint;
let memberUserId: bigint;
let memberId: bigint;
let planId: bigint;
let membershipId: bigint;

let ownerToken: string;
let memberToken: string;

const createdExpenseIds: bigint[] = [];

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
      full_name: "M17 Owner",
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
      full_name: "M17 Member",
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

  const member = await prisma.members.create({
    data: { user_id: memberUserId, created_by: ownerUserId },
  });
  memberId = member.id;

  const plan = await prisma.membership_plans.create({
    data: {
      name: `M17 Plan ${suffix}`,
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
      prepaid_amount: 0,
      start_date: parseDateOnly("2025-07-01"),
      end_date: parseDateOnly("2025-07-30"),
      created_by: ownerUserId,
    },
  });
  membershipId = ms.id;
});

afterAll(async () => {
  // expenses has no forbid_delete trigger; payments, refunds, and audit_logs are append-only.
  if (createdExpenseIds.length > 0) {
    await prisma.expenses.deleteMany({
      where: { id: { in: createdExpenseIds } },
    });
  }
  await prisma.refresh_tokens.deleteMany({
    where: { user_id: { in: [ownerUserId, memberUserId] } },
  });
  for (const uid of [memberUserId, ownerUserId]) {
    try {
      await prisma.users.deleteMany({ where: { id: uid } });
    } catch {
      // Ignore FK constraint when referenced by append-only payments/audit_logs
    }
  }
});

describe("Module 17: Expenses & Finance Analytics integration tests", () => {
  it("enforces RBAC and handles expense CRUD, filtering, audit logging, and voiding", async () => {
    const unauth = await listExpensesRoute(
      makeRequest("http://localhost/api/v1/expenses")
    );
    expect(unauth.status).toBe(401);

    const forbidden = await listExpensesRoute(
      makeRequest("http://localhost/api/v1/expenses", { token: memberToken })
    );
    expect(forbidden.status).toBe(403);

    // Rejects nonexistent receipt_file_id without fabricating a URL
    const badFileRes = await createExpenseRoute(
      makeRequest("http://localhost/api/v1/expenses", {
        method: "POST",
        token: ownerToken,
        body: { category: "rent", amount: "100.00", receipt_file_id: 999999999 },
      })
    );
    expect(badFileRes.status).toBe(404);

    // Create expense
    const createRes = await createExpenseRoute(
      makeRequest("http://localhost/api/v1/expenses", {
        method: "POST",
        token: ownerToken,
        body: {
          category: "electricity",
          amount: "150.25",
          spent_on: "2025-07-15",
          description: `M17 Power ${suffix}`,
        },
      })
    );
    expect(createRes.status).toBe(201);
    const createdBody = await createRes.json();
    const expenseId = BigInt(createdBody.data.id);
    createdExpenseIds.push(expenseId);
    expect(createdBody.data.amount).toBe("150.25");
    expect(createdBody.data.spent_on).toBe("2025-07-15");
    expect(createdBody.data.receipt_file_id).toBeNull();

    // Update expense
    const patchRes = await updateExpenseRoute(
      makeRequest(`http://localhost/api/v1/expenses/${expenseId.toString()}`, {
        method: "PATCH",
        token: ownerToken,
        body: { amount: "175.50", description: `M17 Power Updated ${suffix}` },
      }),
      { params: Promise.resolve({ id: expenseId.toString() }) }
    );
    expect(patchRes.status).toBe(200);
    expect((await patchRes.json()).data.amount).toBe("175.50");

    // Filter list
    const listRes = await listExpensesRoute(
      makeRequest(
        "http://localhost/api/v1/expenses?category=electricity&from=2025-07-01&to=2025-07-31&page=1&page_size=20",
        { token: ownerToken }
      )
    );
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(
      listBody.data.items.some((e: { id: string }) => e.id === expenseId.toString())
    ).toBe(true);

    // Void expense
    const voidRes = await voidExpenseRoute(
      makeRequest(
        `http://localhost/api/v1/expenses/${expenseId.toString()}/void`,
        {
          method: "POST",
          token: ownerToken,
          body: { reason: "Entered twice" },
        }
      ),
      { params: Promise.resolve({ id: expenseId.toString() }) }
    );
    expect(voidRes.status).toBe(200);
    const voidBody = await voidRes.json();
    expect(voidBody.data.voided_at).not.toBeNull();
    expect(voidBody.data.void_reason).toBe("Entered twice");

    // Repeated void and edit on voided expense must return 409
    const reVoidRes = await voidExpenseRoute(
      makeRequest(
        `http://localhost/api/v1/expenses/${expenseId.toString()}/void`,
        {
          method: "POST",
          token: ownerToken,
          body: { reason: "Again" },
        }
      ),
      { params: Promise.resolve({ id: expenseId.toString() }) }
    );
    expect(reVoidRes.status).toBe(409);

    const editVoidedRes = await updateExpenseRoute(
      makeRequest(`http://localhost/api/v1/expenses/${expenseId.toString()}`, {
        method: "PATCH",
        token: ownerToken,
        body: { amount: "200.00" },
      }),
      { params: Promise.resolve({ id: expenseId.toString() }) }
    );
    expect(editVoidedRes.status).toBe(409);

    // Verify audit logs recorded for created, updated, voided
    const audits = await prisma.audit_logs.findMany({
      where: { entity_type: "expense", entity_id: expenseId.toString() },
      orderBy: { created_at: "asc" },
    });
    expect(audits.map((a) => a.action)).toEqual([
      "expense.created",
      "expense.updated",
      "expense.voided",
    ]);
  });

  it("computes exact ETB finance summary, monthly series, and outstanding balances", async () => {
    const forbiddenSum = await financeSummaryRoute(
      makeRequest(
        "http://localhost/api/v1/finance/summary?from=2025-07-01&to=2025-07-31",
        { token: memberToken }
      )
    );
    expect(forbiddenSum.status).toBe(403);

    const beforeSumRes = await financeSummaryRoute(
      makeRequest(
        "http://localhost/api/v1/finance/summary?from=2025-07-01&to=2025-07-31",
        { token: ownerToken }
      )
    );
    expect(beforeSumRes.status).toBe(200);
    const beforeSum = (await beforeSumRes.json()).data;

    // 1. Verified payment 1000.00 + Pending payment 400.00 + Refund 200.00 on 2025-07-15 (Addis Ababa)
    const c1 = await prisma.receipt_counter.update({
      where: { id: 1 },
      data: { last_no: { increment: 1 } },
    });
    const verifiedPay = await prisma.payments.create({
      data: {
        receipt_no: c1.last_no,
        member_id: memberId,
        membership_id: membershipId,
        payment_type: "membership",
        method: "cash",
        status: "verified",
        amount: 1000,
        paid_at: new Date("2025-07-15T12:00:00.000+03:00"),
        recorded_by: ownerUserId,
        verified_by: ownerUserId,
        verified_at: new Date("2025-07-15T12:01:00.000+03:00"),
      },
    });

    const c2 = await prisma.receipt_counter.update({
      where: { id: 1 },
      data: { last_no: { increment: 1 } },
    });
    await prisma.payments.create({
      data: {
        receipt_no: c2.last_no,
        member_id: memberId,
        membership_id: membershipId,
        payment_type: "membership",
        method: "bank_transfer",
        status: "pending",
        amount: 400,
        reference_no: `M17-PEND-${suffix}`,
        paid_at: new Date("2025-07-15T12:02:00.000+03:00"),
        recorded_by: ownerUserId,
      },
    });

    await prisma.refunds.create({
      data: {
        payment_id: verifiedPay.id,
        amount: 200,
        reason: "Partial refund",
        approved_by: ownerUserId,
        created_at: new Date("2025-07-15T12:05:00.000+03:00"),
      },
    });

    // 2. Active expense 150.25 + Voided expense 500.00 on 2025-07-15
    const activeExp = await createExpenseRoute(
      makeRequest("http://localhost/api/v1/expenses", {
        method: "POST",
        token: ownerToken,
        body: {
          category: "water",
          amount: "150.25",
          spent_on: "2025-07-15",
          description: `M17 Water ${suffix}`,
        },
      })
    );
    const activeExpId = BigInt((await activeExp.json()).data.id);
    createdExpenseIds.push(activeExpId);

    const voidedExp = await createExpenseRoute(
      makeRequest("http://localhost/api/v1/expenses", {
        method: "POST",
        token: ownerToken,
        body: {
          category: "cleaning",
          amount: "500.00",
          spent_on: "2025-07-15",
          description: `M17 Voided ${suffix}`,
        },
      })
    );
    const voidedExpId = BigInt((await voidedExp.json()).data.id);
    createdExpenseIds.push(voidedExpId);
    await voidExpenseRoute(
      makeRequest(
        `http://localhost/api/v1/expenses/${voidedExpId.toString()}/void`,
        {
          method: "POST",
          token: ownerToken,
          body: { reason: "Cancelled purchase" },
        }
      ),
      { params: Promise.resolve({ id: voidedExpId.toString() }) }
    );

    const afterSumRes = await financeSummaryRoute(
      makeRequest(
        "http://localhost/api/v1/finance/summary?from=2025-07-01&to=2025-07-31",
        { token: ownerToken }
      )
    );
    expect(afterSumRes.status).toBe(200);
    const afterSum = (await afterSumRes.json()).data;

    expect(
      fromCents(toCents(afterSum.revenue) - toCents(beforeSum.revenue))
    ).toBe("1000.00");
    expect(
      fromCents(toCents(afterSum.refunds) - toCents(beforeSum.refunds))
    ).toBe("200.00");
    expect(
      fromCents(toCents(afterSum.expenses) - toCents(beforeSum.expenses))
    ).toBe("150.25");
    expect(
      fromCents(toCents(afterSum.net_profit) - toCents(beforeSum.net_profit))
    ).toBe("649.75");
    expect(afterSum.pending_count).toBeGreaterThanOrEqual(
      beforeSum.pending_count + 1
    );

    // Monthly endpoint for 2025
    const monthlyRes = await financeMonthlyRoute(
      makeRequest("http://localhost/api/v1/finance/monthly?year=2025", {
        token: ownerToken,
      })
    );
    expect(monthlyRes.status).toBe(200);
    const monthlyBody = await monthlyRes.json();
    const july = monthlyBody.data.find(
      (m: { month: string }) => m.month === "2025-07-01"
    );
    expect(july).toBeDefined();

    // Outstanding endpoint (price 1500 - (1000 verified - 200 refund = 800 collected) = 700 outstanding; 400 pending -> 300 not_yet_paid)
    let row:
      | {
          membership_id: string;
          collected: string;
          awaiting_verification: string;
          outstanding: string;
          not_yet_paid: string;
        }
      | undefined;
    for (let page = 1; page <= 20; page++) {
      const outRes = await financeOutstandingRoute(
        makeRequest(
          `http://localhost/api/v1/finance/outstanding?page=${page}&page_size=100`,
          { token: ownerToken }
        )
      );
      expect(outRes.status).toBe(200);
      const outBody = await outRes.json();
      row = outBody.data.items.find(
        (i: { membership_id: string }) =>
          i.membership_id === membershipId.toString()
      );
      if (row || outBody.data.items.length < 100) break;
    }
    expect(row).toBeDefined();
    expect(row!.collected).toBe("800.00");
    expect(row!.awaiting_verification).toBe("400.00");
    expect(row!.outstanding).toBe("700.00");
    expect(row!.not_yet_paid).toBe("300.00");
  });
});
