import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors/app-error";
import { ClientMetadata } from "@/lib/http/request";
import { recordAuditLog } from "@/lib/audit/audit-log";
import {
  formatDateOnly,
  getGymTodayDate,
  parseDateOnly,
} from "@/lib/utils/date";
import { fromCents, toCents } from "@/lib/utils/money";
import {
  CreateExpenseInput,
  FinanceMonthlyQuery,
  FinanceSummaryQuery,
  ListExpensesQuery,
  ListOutstandingQuery,
  UpdateExpenseInput,
  VoidExpenseInput,
} from "@/validators/finance";

const EXPENSE_INCLUDE = {
  users_expenses_recorded_byTousers: {
    select: { id: true, full_name: true },
  },
} satisfies Prisma.expensesInclude;

type ExpenseWithUser = Prisma.expensesGetPayload<{
  include: typeof EXPENSE_INCLUDE;
}>;

function parseReceiptFileId(receiptUrl: string | null): string | null {
  if (!receiptUrl) return null;
  const match = receiptUrl.match(/^\/api\/v1\/files\/(\d+)$/);
  return match ? match[1]! : null;
}

function formatExpense(e: ExpenseWithUser) {
  return {
    id: e.id.toString(),
    category: e.category,
    amount: fromCents(toCents(e.amount)),
    spent_on: formatDateOnly(e.spent_on),
    description: e.description,
    receipt_file_id: parseReceiptFileId(e.receipt_url),
    recorded_by: {
      id: e.users_expenses_recorded_byTousers.id.toString(),
      full_name: e.users_expenses_recorded_byTousers.full_name,
    },
    voided_at: e.voided_at,
    void_reason: e.void_reason,
  };
}

async function resolveReceiptUrl(
  db: Prisma.TransactionClient | typeof prisma,
  receiptFileId?: number | null
): Promise<string | null | undefined> {
  if (receiptFileId === undefined) return undefined;
  if (receiptFileId === null) return null;

  const file = await db.files.findUnique({
    where: { id: BigInt(receiptFileId) },
    select: { id: true, purpose: true },
  });
  if (!file) {
    throw new NotFoundError("Receipt file not found");
  }
  if (file.purpose !== "expense_receipt") {
    throw new ValidationError(
      "Referenced file must have purpose 'expense_receipt'"
    );
  }
  return `/api/v1/files/${file.id.toString()}`;
}

export async function listExpenses(query: ListExpensesQuery) {
  const where: Prisma.expensesWhereInput = {};

  if (query.category) {
    where.category = query.category;
  }

  if (query.from || query.to) {
    where.spent_on = {
      ...(query.from ? { gte: parseDateOnly(query.from) } : {}),
      ...(query.to ? { lte: parseDateOnly(query.to) } : {}),
    };
  }

  const skip = (query.page - 1) * query.limit;
  const total = await prisma.expenses.count({ where });
  const rows = await prisma.expenses.findMany({
    where,
    orderBy: [{ spent_on: "desc" }, { id: "desc" }],
    skip,
    take: query.limit,
    include: EXPENSE_INCLUDE,
  });

  return {
    items: rows.map(formatExpense),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function createExpense(
  input: CreateExpenseInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const spentOn = input.spent_on
    ? parseDateOnly(input.spent_on)
    : getGymTodayDate();
  const amountCents = toCents(input.amount);
  const amountStr = fromCents(amountCents);

  const created = await prisma.$transaction(async (tx) => {
    const receiptUrl = await resolveReceiptUrl(tx, input.receipt_file_id);

    const expense = await tx.expenses.create({
      data: {
        category: input.category,
        amount: amountStr,
        spent_on: spentOn,
        description: input.description ?? null,
        receipt_url: receiptUrl ?? null,
        recorded_by: actor.userId,
      },
      include: EXPENSE_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "expense.created",
      entityType: "expense",
      entityId: expense.id.toString(),
      afterData: {
        category: expense.category,
        amount: amountStr,
        spent_on: formatDateOnly(expense.spent_on),
        description: expense.description,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return expense;
  });

  return formatExpense(created);
}

export async function updateExpense(
  expenseId: bigint,
  input: UpdateExpenseInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const updated = await prisma.$transaction(async (tx) => {
    const receiptUrl = await resolveReceiptUrl(tx, input.receipt_file_id);
    const existing = await tx.expenses.findUnique({
      where: { id: expenseId },
      include: EXPENSE_INCLUDE,
    });

    if (!existing) {
      throw new NotFoundError("Expense not found");
    }

    if (existing.voided_at !== null) {
      throw new ConflictError("Voided expenses cannot be edited");
    }

    const nextAmount =
      input.amount !== undefined
        ? fromCents(toCents(input.amount))
        : fromCents(toCents(existing.amount));
    const nextSpentOn =
      input.spent_on !== undefined
        ? parseDateOnly(input.spent_on)
        : existing.spent_on;
    const nextCategory = input.category ?? existing.category;
    const nextDescription =
      input.description !== undefined ? input.description : existing.description;

    const saved = await tx.expenses.update({
      where: { id: expenseId },
      data: {
        category: nextCategory,
        amount: nextAmount,
        spent_on: nextSpentOn,
        description: nextDescription,
        ...(receiptUrl !== undefined ? { receipt_url: receiptUrl } : {}),
      },
      include: EXPENSE_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "expense.updated",
      entityType: "expense",
      entityId: expenseId.toString(),
      beforeData: {
        category: existing.category,
        amount: fromCents(toCents(existing.amount)),
        spent_on: formatDateOnly(existing.spent_on),
        description: existing.description,
      },
      afterData: {
        category: saved.category,
        amount: nextAmount,
        spent_on: formatDateOnly(saved.spent_on),
        description: saved.description,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return saved;
  });

  return formatExpense(updated);
}

export async function voidExpense(
  expenseId: bigint,
  input: VoidExpenseInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const voided = await prisma.$transaction(async (tx) => {
    const existing = await tx.expenses.findUnique({
      where: { id: expenseId },
      include: EXPENSE_INCLUDE,
    });

    if (!existing) {
      throw new NotFoundError("Expense not found");
    }

    if (existing.voided_at !== null) {
      throw new ConflictError("Expense is already voided");
    }

    const saved = await tx.expenses.update({
      where: { id: expenseId },
      data: {
        voided_at: new Date(),
        voided_by: actor.userId,
        void_reason: input.reason,
      },
      include: EXPENSE_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "expense.voided",
      entityType: "expense",
      entityId: expenseId.toString(),
      beforeData: {
        voided_at: null,
        amount: fromCents(toCents(existing.amount)),
      },
      afterData: {
        voided_at: saved.voided_at,
        void_reason: saved.void_reason,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return saved;
  });

  return formatExpense(voided);
}

export async function getFinanceSummary(query: FinanceSummaryQuery) {
  const fromDate = parseDateOnly(query.from);
  const toDate = parseDateOnly(query.to);

  const [revRows, refundRows, expenseAgg, pendingAgg] = await Promise.all([
    prisma.$queryRaw<
      Array<{
        payment_type: string;
        method: string;
        revenue: Prisma.Decimal;
      }>
    >`
      SELECT payment_type::text AS payment_type,
             method::text AS method,
             COALESCE(SUM(revenue), 0) AS revenue
      FROM v_daily_revenue
      WHERE day >= ${fromDate}::date AND day <= ${toDate}::date
      GROUP BY payment_type, method
    `,
    prisma.$queryRaw<Array<{ total: Prisma.Decimal | null }>>`
      SELECT COALESCE(SUM(refunded), 0) AS total
      FROM v_daily_refunds
      WHERE day >= ${fromDate}::date AND day <= ${toDate}::date
    `,
    prisma.expenses.aggregate({
      where: {
        voided_at: null,
        spent_on: { gte: fromDate, lte: toDate },
      },
      _sum: { amount: true },
    }),
    prisma.payments.aggregate({
      where: { status: "pending" },
      _count: { _all: true },
      _sum: { amount: true },
    }),
  ]);

  let revenueCents = BigInt(0);
  const byTypeCents = new Map<string, bigint>();
  const byMethodCents = new Map<string, bigint>();

  for (const r of revRows) {
    const c = toCents(r.revenue);
    revenueCents += c;
    byTypeCents.set(r.payment_type, (byTypeCents.get(r.payment_type) ?? BigInt(0)) + c);
    byMethodCents.set(r.method, (byMethodCents.get(r.method) ?? BigInt(0)) + c);
  }

  const refundsCents = toCents(refundRows[0]?.total ?? 0);
  const expensesCents = toCents(expenseAgg._sum.amount ?? 0);
  const netProfitCents = revenueCents - refundsCents - expensesCents;
  const pendingCents = toCents(pendingAgg._sum.amount ?? 0);

  const byType: Record<string, string> = {};
  for (const [k, v] of byTypeCents.entries()) {
    byType[k] = fromCents(v);
  }

  const byMethod: Record<string, string> = {};
  for (const [k, v] of byMethodCents.entries()) {
    byMethod[k] = fromCents(v);
  }

  return {
    from: query.from,
    to: query.to,
    revenue: fromCents(revenueCents),
    refunds: fromCents(refundsCents),
    expenses: fromCents(expensesCents),
    net_profit: fromCents(netProfitCents),
    by_type: byType,
    by_method: byMethod,
    pending_amount: fromCents(pendingCents),
    pending_count: pendingAgg._count._all,
  };
}

export async function getFinanceMonthly(query: FinanceMonthlyQuery) {
  const gymYear =
    query.year ?? Number(formatDateOnly(getGymTodayDate()).slice(0, 4));
  const yearStart = parseDateOnly(`${gymYear}-01-01`);
  const yearEnd = parseDateOnly(`${gymYear}-12-31`);

  const rows = await prisma.$queryRaw<
    Array<{
      month: Date;
      revenue: Prisma.Decimal;
      refunds: Prisma.Decimal;
      expenses: Prisma.Decimal;
      net_profit: Prisma.Decimal;
    }>
  >`
    SELECT month, revenue, refunds, expenses, net_profit
    FROM v_monthly_finance
    WHERE month >= ${yearStart}::date AND month <= ${yearEnd}::date
    ORDER BY month ASC
  `;

  return rows.map((r) => ({
    month: formatDateOnly(r.month),
    revenue: fromCents(toCents(r.revenue)),
    refunds: fromCents(toCents(r.refunds)),
    expenses: fromCents(toCents(r.expenses)),
    net_profit: fromCents(toCents(r.net_profit)),
  }));
}

export async function listOutstandingBalances(query: ListOutstandingQuery) {
  const skip = (query.page - 1) * query.limit;

  const countRows = await prisma.$queryRaw<Array<{ cnt: bigint }>>`
    SELECT count(*)::bigint AS cnt
    FROM v_membership_balance
    WHERE outstanding > 0
  `;
  const total = Number(countRows[0]?.cnt ?? 0);

  const rows = await prisma.$queryRaw<
    Array<{
      membership_id: bigint;
      member_id: bigint;
      membership_code: string;
      full_name: string;
      phone: string;
      photo_url: string | null;
      price_charged: Prisma.Decimal;
      collected: Prisma.Decimal;
      awaiting_verification: Prisma.Decimal;
      outstanding: Prisma.Decimal;
      not_yet_paid: Prisma.Decimal;
      end_date: Date;
    }>
  >`
    SELECT vb.membership_id,
           vb.member_id,
           m.membership_code,
           u.full_name,
           u.phone,
           u.photo_url,
           vb.price_charged,
           vb.collected,
           vb.awaiting_verification,
           vb.outstanding,
           vb.not_yet_paid,
           ms.end_date
    FROM v_membership_balance vb
    JOIN memberships ms ON ms.id = vb.membership_id
    JOIN members m ON m.id = vb.member_id
    JOIN users u ON u.id = m.user_id
    WHERE vb.outstanding > 0
    ORDER BY vb.outstanding DESC, ms.end_date ASC, vb.membership_id ASC
    LIMIT ${query.limit}
    OFFSET ${skip}
  `;

  return {
    items: rows.map((r) => ({
      membership_id: r.membership_id.toString(),
      member: {
        id: r.member_id.toString(),
        membership_code: r.membership_code,
        full_name: r.full_name,
        phone: r.phone,
        photo_url: r.photo_url,
      },
      price_charged: fromCents(toCents(r.price_charged)),
      collected: fromCents(toCents(r.collected)),
      awaiting_verification: fromCents(toCents(r.awaiting_verification)),
      outstanding: fromCents(toCents(r.outstanding)),
      not_yet_paid: fromCents(toCents(r.not_yet_paid)),
      end_date: formatDateOnly(r.end_date),
    })),
    total,
    page: query.page,
    limit: query.limit,
  };
}
