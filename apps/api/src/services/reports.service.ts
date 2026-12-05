import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import { ForbiddenError } from "@/lib/errors/app-error";
import {
  formatDateOnly,
  getGymTodayDate,
  parseDateOnly,
} from "@/lib/utils/date";
import {
  ReportData,
  ReportCell,
} from "@/lib/reports/exporters";
import {
  ReportName,
  resolveReportDateRange,
  RunReportQuery,
} from "@/validators/reports";

const MAX_REPORT_ROWS = 2000;

export function formatMoneyCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function decimalToCents(val: unknown): number {
  if (val === null || val === undefined) return 0;
  return Math.round(Number(val) * 100);
}

function toMoneyString(val: unknown): string {
  return formatMoneyCents(decimalToCents(val));
}

// =====================================================================
// DASHBOARD SUMMARY (GET /api/v1/dashboard/summary)
// =====================================================================

export async function getDashboardSummary(actor: AuthContext) {
  const canMembers = actor.permissions.has("members.read");
  const canAttendance = actor.permissions.has("attendance.view");
  const canFinance = actor.permissions.has("finance.view");

  if (!canMembers && !canAttendance && !canFinance) {
    throw new ForbiddenError(
      "You do not have permission to view dashboard summary"
    );
  }

  const gymToday = getGymTodayDate();
  const todayStr = formatDateOnly(gymToday);
  const monthStart = parseDateOnly(`${todayStr.slice(0, 7)}-01`);

  const dashboard: Record<string, unknown> = {};

  if (canMembers) {
    const [statusCounts, newRegsMonth, expiringBuckets, recentRegs] =
      await Promise.all([
        prisma.$queryRaw<Array<{ status: string; cnt: bigint }>>`
          SELECT status, count(*)::bigint AS cnt
          FROM v_member_status
          GROUP BY status
        `,
        prisma.members.count({
          where: {
            registered_on: { gte: monthStart, lte: gymToday },
          },
        }),
        prisma.$queryRaw<Array<{ bucket: string; cnt: bigint }>>`
          SELECT bucket, count(*)::bigint AS cnt
          FROM v_expiring_memberships
          GROUP BY bucket
        `,
        prisma.members.findMany({
          orderBy: { created_at: "desc" },
          take: 5,
          select: {
            id: true,
            membership_code: true,
            users_members_user_idTousers: {
              select: { full_name: true, phone: true, photo_url: true },
            },
          },
        }),
      ]);

    const statusMap = new Map(
      statusCounts.map((r) => [r.status, Number(r.cnt)])
    );
    const active = statusMap.get("active") ?? 0;
    const expired = statusMap.get("expired") ?? 0;
    const suspended = statusMap.get("suspended") ?? 0;
    const frozen = statusMap.get("frozen") ?? 0;
    const inactive = statusMap.get("inactive") ?? 0;

    const expMap = new Map(
      expiringBuckets.map((r) => [r.bucket, Number(r.cnt)])
    );

    dashboard.members = {
      total: active + expired + suspended + frozen + inactive,
      active,
      expired,
      suspended,
      frozen,
      inactive,
    };
    dashboard.new_registrations_this_month = newRegsMonth;
    dashboard.expiring = {
      in_7_days: expMap.get("7_days") ?? 0,
      in_3_days: expMap.get("3_days") ?? 0,
      in_1_day: expMap.get("1_day") ?? 0,
      expired: expMap.get("expired") ?? 0,
    };
    dashboard.recent_registrations = recentRegs.map((m) => ({
      id: m.id.toString(),
      membership_code: m.membership_code,
      full_name: m.users_members_user_idTousers.full_name,
      phone: m.users_members_user_idTousers.phone,
      photo_url: m.users_members_user_idTousers.photo_url,
    }));
  }

  if (canAttendance) {
    const [checkinsToday, busyRows, recentCheckins] = await Promise.all([
      prisma.attendance.count({ where: { local_date: gymToday } }),
      prisma.$queryRaw<
        Array<{
          inside_now: number;
          capacity: number | null;
          pct_full: unknown;
          level: string;
        }>
      >`SELECT inside_now, capacity, pct_full, level FROM v_gym_busy_now LIMIT 1`,
      prisma.attendance.findMany({
        where: { local_date: gymToday },
        orderBy: { checked_in_at: "desc" },
        take: 5,
        select: {
          id: true,
          local_date: true,
          checked_in_at: true,
          checked_out_at: true,
          check_in_method: true,
          auto_closed: true,
          members: {
            select: {
              id: true,
              membership_code: true,
              users_members_user_idTousers: {
                select: { full_name: true, phone: true },
              },
            },
          },
        },
      }),
    ]);

    const busy = busyRows[0];
    dashboard.attendance = {
      checkins_today: checkinsToday,
      inside_now: busy?.inside_now ?? 0,
      busy: {
        inside_now: busy?.inside_now ?? 0,
        capacity: busy?.capacity ?? null,
        pct_full:
          busy?.pct_full !== null && busy?.pct_full !== undefined
            ? Number(busy.pct_full)
            : null,
        level: busy?.level ?? "unknown",
      },
    };
    dashboard.recent_checkins = recentCheckins.map((a) => ({
      id: a.id.toString(),
      member: {
        id: a.members.id.toString(),
        membership_code: a.members.membership_code,
        full_name: a.members.users_members_user_idTousers.full_name,
        phone: a.members.users_members_user_idTousers.phone,
      },
      local_date: formatDateOnly(a.local_date),
      checked_in_at: a.checked_in_at,
      checked_out_at: a.checked_out_at,
      check_in_method: a.check_in_method,
      auto_closed: a.auto_closed,
    }));
  }

  if (canFinance) {
    const [
      monthlyFinanceRows,
      todayRevRows,
      todayRefRows,
      pendingAgg,
      outstandingRows,
      recentPayments,
    ] = await Promise.all([
      prisma.$queryRaw<
        Array<{
          revenue: unknown;
          refunds: unknown;
          expenses: unknown;
          net_profit: unknown;
        }>
      >`
        SELECT revenue, refunds, expenses, net_profit
        FROM v_monthly_finance
        WHERE month = ${monthStart}::date
        LIMIT 1
      `,
      prisma.$queryRaw<Array<{ total: unknown }>>`
        SELECT COALESCE(SUM(revenue), 0) AS total
        FROM v_daily_revenue
        WHERE day = ${gymToday}::date
      `,
      prisma.$queryRaw<Array<{ total: unknown }>>`
        SELECT COALESCE(SUM(refunded), 0) AS total
        FROM v_daily_refunds
        WHERE day = ${gymToday}::date
      `,
      prisma.payments.aggregate({
        where: { status: "pending" },
        _count: { _all: true },
        _sum: { amount: true },
      }),
      prisma.$queryRaw<Array<{ total: unknown }>>`
        SELECT COALESCE(SUM(outstanding), 0) AS total
        FROM v_membership_balance
      `,
      prisma.payments.findMany({
        orderBy: { paid_at: "desc" },
        take: 5,
        select: {
          id: true,
          receipt_no: true,
          payment_type: true,
          method: true,
          amount: true,
          status: true,
          paid_at: true,
          members: {
            select: {
              id: true,
              membership_code: true,
              users_members_user_idTousers: { select: { full_name: true } },
            },
          },
        },
      }),
    ]);

    const mf = monthlyFinanceRows[0];
    const todayCollectedCents =
      decimalToCents(todayRevRows[0]?.total) -
      decimalToCents(todayRefRows[0]?.total);

    dashboard.money = {
      month_revenue: toMoneyString(mf?.revenue),
      month_refunds: toMoneyString(mf?.refunds),
      month_expenses: toMoneyString(mf?.expenses),
      month_net_profit: toMoneyString(mf?.net_profit),
      today_collected: formatMoneyCents(todayCollectedCents),
      pending_count: pendingAgg._count._all,
      pending_amount: toMoneyString(pendingAgg._sum.amount),
      outstanding_total: toMoneyString(outstandingRows[0]?.total),
    };
    dashboard.recent_payments = recentPayments.map((p) => ({
      id: p.id.toString(),
      receipt_no: p.receipt_no.toString(),
      payment_type: p.payment_type,
      method: p.method,
      amount: toMoneyString(p.amount),
      status: p.status,
      paid_at: p.paid_at,
      member: p.members
        ? {
            id: p.members.id.toString(),
            membership_code: p.members.membership_code,
            full_name: p.members.users_members_user_idTousers.full_name,
          }
        : null,
    }));
  }

  return dashboard;
}

// =====================================================================
// REPORTS (GET /api/v1/reports/{report})
// =====================================================================

export async function runReport(
  reportName: ReportName,
  query: RunReportQuery
): Promise<ReportData> {
  const { from, to } = resolveReportDateRange(query.from, query.to);
  const fromDate = parseDateOnly(from);
  const toDate = parseDateOnly(to);

  switch (reportName) {
    case "registrations": {
      const [totalCount, rows] = await Promise.all([
        prisma.members.count({
          where: { registered_on: { gte: fromDate, lte: toDate } },
        }),
        prisma.members.findMany({
          where: { registered_on: { gte: fromDate, lte: toDate } },
          orderBy: [{ registered_on: "desc" }, { id: "desc" }],
          take: MAX_REPORT_ROWS,
          select: {
            membership_code: true,
            gender: true,
            registered_on: true,
            manual_status: true,
            users_members_user_idTousers: {
              select: { full_name: true, phone: true },
            },
          },
        }),
      ]);

      return {
        name: "registrations",
        from,
        to,
        columns: [
          "membership_code",
          "full_name",
          "phone",
          "gender",
          "registered_on",
          "manual_status",
        ],
        rows: rows.map((r): ReportCell[] => [
          r.membership_code,
          r.users_members_user_idTousers.full_name,
          r.users_members_user_idTousers.phone,
          r.gender ?? null,
          formatDateOnly(r.registered_on),
          r.manual_status,
        ]),
        totals: { total_registrations: totalCount },
      };
    }

    case "memberships": {
      const [agg, rows] = await Promise.all([
        prisma.memberships.aggregate({
          where: { start_date: { gte: fromDate, lte: toDate } },
          _count: { _all: true },
          _sum: { price_charged: true },
        }),
        prisma.memberships.findMany({
          where: { start_date: { gte: fromDate, lte: toDate } },
          orderBy: [{ start_date: "desc" }, { id: "desc" }],
          take: MAX_REPORT_ROWS,
          select: {
            plan_name: true,
            start_date: true,
            end_date: true,
            duration_days: true,
            price_charged: true,
            cancelled_at: true,
            members: {
              select: {
                membership_code: true,
                users_members_user_idTousers: { select: { full_name: true } },
              },
            },
          },
        }),
      ]);

      return {
        name: "memberships",
        from,
        to,
        columns: [
          "membership_code",
          "member_name",
          "plan_name",
          "start_date",
          "end_date",
          "duration_days",
          "price_charged_etb",
          "status",
        ],
        rows: rows.map((r): ReportCell[] => [
          r.members.membership_code,
          r.members.users_members_user_idTousers.full_name,
          r.plan_name,
          formatDateOnly(r.start_date),
          formatDateOnly(r.end_date),
          r.duration_days,
          toMoneyString(r.price_charged),
          r.cancelled_at ? "cancelled" : "active_or_historical",
        ]),
        totals: {
          total_memberships: agg._count._all,
          total_price_charged_etb: toMoneyString(agg._sum.price_charged),
        },
      };
    }

    case "revenue": {
      const rows = await prisma.$queryRaw<
        Array<{
          day: Date;
          payments: bigint;
          gross_revenue: unknown;
          refunded: unknown;
        }>
      >`
        WITH rev AS (
          SELECT day, SUM(payments)::bigint AS payments, COALESCE(SUM(revenue), 0) AS gross_revenue
          FROM v_daily_revenue
          WHERE day BETWEEN ${fromDate}::date AND ${toDate}::date
          GROUP BY day
        ),
        ref AS (
          SELECT day, COALESCE(SUM(refunded), 0) AS refunded
          FROM v_daily_refunds
          WHERE day BETWEEN ${fromDate}::date AND ${toDate}::date
          GROUP BY day
        ),
        days AS (
          SELECT day FROM rev UNION SELECT day FROM ref
        )
        SELECT d.day,
               COALESCE(rev.payments, 0)::bigint AS payments,
               COALESCE(rev.gross_revenue, 0) AS gross_revenue,
               COALESCE(ref.refunded, 0) AS refunded
        FROM days d
        LEFT JOIN rev ON rev.day = d.day
        LEFT JOIN ref ON ref.day = d.day
        ORDER BY d.day ASC
      `;

      let totalPayments = 0;
      let grossCents = 0;
      let refundedCents = 0;

      const formattedRows = rows.map((r): ReportCell[] => {
        const payCnt = Number(r.payments);
        const gCents = decimalToCents(r.gross_revenue);
        const rfCents = decimalToCents(r.refunded);
        totalPayments += payCnt;
        grossCents += gCents;
        refundedCents += rfCents;

        return [
          formatDateOnly(r.day),
          payCnt,
          formatMoneyCents(gCents),
          formatMoneyCents(rfCents),
          formatMoneyCents(gCents - rfCents),
        ];
      });

      return {
        name: "revenue",
        from,
        to,
        columns: [
          "day",
          "payment_count",
          "gross_revenue_etb",
          "refunded_etb",
          "net_revenue_etb",
        ],
        rows: formattedRows,
        totals: {
          total_payments: totalPayments,
          gross_revenue_etb: formatMoneyCents(grossCents),
          total_refunded_etb: formatMoneyCents(refundedCents),
          net_revenue_etb: formatMoneyCents(grossCents - refundedCents),
        },
      };
    }

    case "payments": {
      const [totalsRows, rows] = await Promise.all([
        prisma.$queryRaw<
          Array<{
            total_count: bigint;
            verified_amount: unknown;
            pending_amount: unknown;
            voided_amount: unknown;
          }>
        >`
          SELECT count(*)::bigint AS total_count,
                 COALESCE(SUM(amount) FILTER (WHERE status = 'verified'), 0) AS verified_amount,
                 COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0) AS pending_amount,
                 COALESCE(SUM(amount) FILTER (WHERE status = 'voided'), 0) AS voided_amount
          FROM payments
          WHERE gym_local_date(paid_at) BETWEEN ${fromDate}::date AND ${toDate}::date
        `,
        prisma.$queryRaw<
          Array<{
            receipt_no: bigint;
            paid_day: Date;
            member_name: string | null;
            payment_type: string;
            method: string;
            amount: unknown;
            status: string;
            reference_no: string | null;
          }>
        >`
          SELECT p.receipt_no,
                 gym_local_date(p.paid_at) AS paid_day,
                 u.full_name AS member_name,
                 p.payment_type::text AS payment_type,
                 p.method::text AS method,
                 p.amount,
                 p.status::text AS status,
                 p.reference_no
          FROM payments p
          LEFT JOIN members m ON m.id = p.member_id
          LEFT JOIN users u ON u.id = m.user_id
          WHERE gym_local_date(p.paid_at) BETWEEN ${fromDate}::date AND ${toDate}::date
          ORDER BY p.paid_at DESC
          LIMIT ${MAX_REPORT_ROWS}
        `,
      ]);

      const t = totalsRows[0];
      return {
        name: "payments",
        from,
        to,
        columns: [
          "receipt_no",
          "paid_date",
          "member_name",
          "payment_type",
          "method",
          "amount_etb",
          "status",
          "reference_no",
        ],
        rows: rows.map((r): ReportCell[] => [
          r.receipt_no.toString(),
          formatDateOnly(r.paid_day),
          r.member_name,
          r.payment_type,
          r.method,
          toMoneyString(r.amount),
          r.status,
          r.reference_no,
        ]),
        totals: {
          total_count: Number(t?.total_count ?? 0),
          verified_amount_etb: toMoneyString(t?.verified_amount),
          pending_amount_etb: toMoneyString(t?.pending_amount),
          voided_amount_etb: toMoneyString(t?.voided_amount),
        },
      };
    }

    case "expenses": {
      const [aggActive, voidedCount, rows] = await Promise.all([
        prisma.expenses.aggregate({
          where: {
            spent_on: { gte: fromDate, lte: toDate },
            voided_at: null,
          },
          _count: { _all: true },
          _sum: { amount: true },
        }),
        prisma.expenses.count({
          where: {
            spent_on: { gte: fromDate, lte: toDate },
            voided_at: { not: null },
          },
        }),
        prisma.expenses.findMany({
          where: { spent_on: { gte: fromDate, lte: toDate } },
          orderBy: [{ spent_on: "desc" }, { id: "desc" }],
          take: MAX_REPORT_ROWS,
          select: {
            spent_on: true,
            category: true,
            description: true,
            amount: true,
            voided_at: true,
          },
        }),
      ]);

      return {
        name: "expenses",
        from,
        to,
        columns: ["spent_on", "category", "description", "amount_etb", "voided"],
        rows: rows.map((r): ReportCell[] => [
          formatDateOnly(r.spent_on),
          r.category,
          r.description ?? null,
          toMoneyString(r.amount),
          r.voided_at !== null,
        ]),
        totals: {
          active_count: aggActive._count._all,
          voided_count: voidedCount,
          total_expenses_etb: toMoneyString(aggActive._sum.amount),
        },
      };
    }

    case "profit": {
      const rows = await prisma.$queryRaw<
        Array<{
          month: Date;
          revenue: unknown;
          refunds: unknown;
          expenses: unknown;
        }>
      >`
        WITH rev AS (
          SELECT date_trunc('month', gym_local_date(paid_at))::date AS month,
                 COALESCE(SUM(amount), 0) AS revenue
          FROM payments
          WHERE status = 'verified'
            AND gym_local_date(paid_at) BETWEEN ${fromDate}::date AND ${toDate}::date
          GROUP BY 1
        ),
        ref AS (
          SELECT date_trunc('month', gym_local_date(created_at))::date AS month,
                 COALESCE(SUM(amount), 0) AS refunds
          FROM refunds
          WHERE gym_local_date(created_at) BETWEEN ${fromDate}::date AND ${toDate}::date
          GROUP BY 1
        ),
        exp AS (
          SELECT date_trunc('month', spent_on)::date AS month,
                 COALESCE(SUM(amount), 0) AS expenses
          FROM expenses
          WHERE voided_at IS NULL
            AND spent_on BETWEEN ${fromDate}::date AND ${toDate}::date
          GROUP BY 1
        ),
        months AS (
          SELECT month FROM rev UNION SELECT month FROM ref UNION SELECT month FROM exp
        )
        SELECT m.month,
               COALESCE(rev.revenue, 0) AS revenue,
               COALESCE(ref.refunds, 0) AS refunds,
               COALESCE(exp.expenses, 0) AS expenses
        FROM months m
        LEFT JOIN rev ON rev.month = m.month
        LEFT JOIN ref ON ref.month = m.month
        LEFT JOIN exp ON exp.month = m.month
        ORDER BY m.month ASC
      `;

      let revCents = 0;
      let refCents = 0;
      let expCents = 0;

      const formattedRows = rows.map((r): ReportCell[] => {
        const rv = decimalToCents(r.revenue);
        const rf = decimalToCents(r.refunds);
        const ex = decimalToCents(r.expenses);
        revCents += rv;
        refCents += rf;
        expCents += ex;

        return [
          formatDateOnly(r.month).slice(0, 7),
          formatMoneyCents(rv),
          formatMoneyCents(rf),
          formatMoneyCents(ex),
          formatMoneyCents(rv - rf - ex),
        ];
      });

      return {
        name: "profit",
        from,
        to,
        columns: [
          "month",
          "revenue_etb",
          "refunds_etb",
          "expenses_etb",
          "net_profit_etb",
        ],
        rows: formattedRows,
        totals: {
          revenue_etb: formatMoneyCents(revCents),
          refunds_etb: formatMoneyCents(refCents),
          expenses_etb: formatMoneyCents(expCents),
          net_profit_etb: formatMoneyCents(revCents - refCents - expCents),
        },
      };
    }

    case "attendance": {
      const rows = await prisma.$queryRaw<
        Array<{
          local_date: Date;
          total_checkins: bigint;
          qr_checkins: bigint;
          manual_checkins: bigint;
          auto_closed_count: bigint;
        }>
      >`
        SELECT local_date,
               count(*)::bigint AS total_checkins,
               count(*) FILTER (WHERE check_in_method = 'qr')::bigint AS qr_checkins,
               count(*) FILTER (WHERE check_in_method = 'manual')::bigint AS manual_checkins,
               count(*) FILTER (WHERE auto_closed)::bigint AS auto_closed_count
        FROM attendance
        WHERE local_date BETWEEN ${fromDate}::date AND ${toDate}::date
        GROUP BY local_date
        ORDER BY local_date ASC
      `;

      let total = 0;
      let qr = 0;
      let manual = 0;
      let autoClosed = 0;

      const formattedRows = rows.map((r): ReportCell[] => {
        const t = Number(r.total_checkins);
        const q = Number(r.qr_checkins);
        const m = Number(r.manual_checkins);
        const a = Number(r.auto_closed_count);
        total += t;
        qr += q;
        manual += m;
        autoClosed += a;
        return [formatDateOnly(r.local_date), t, q, m, a];
      });

      return {
        name: "attendance",
        from,
        to,
        columns: [
          "date",
          "total_checkins",
          "qr_checkins",
          "manual_checkins",
          "auto_closed_count",
        ],
        rows: formattedRows,
        totals: {
          total_checkins: total,
          qr_checkins: qr,
          manual_checkins: manual,
          auto_closed_count: autoClosed,
        },
      };
    }

    case "trainer-performance": {
      const rows = await prisma.$queryRaw<
        Array<{
          trainer_id: bigint;
          trainer_name: string;
          specialization: string | null;
          is_active: boolean;
          active_members: bigint;
          active_plans: bigint;
          assessments_in_period: bigint;
          plan_assignments_in_period: bigint;
        }>
      >`
        SELECT t.id AS trainer_id,
               u.full_name AS trainer_name,
               t.specialization,
               t.is_active,
               (SELECT count(*)::bigint FROM v_current_trainer ct WHERE ct.trainer_id = t.id) AS active_members,
               (SELECT count(*)::bigint FROM workout_plans wp WHERE wp.trainer_id = t.id AND wp.is_active) AS active_plans,
               (SELECT count(*)::bigint FROM fitness_assessments fa
                 WHERE fa.trainer_id = t.id
                   AND fa.assessed_on BETWEEN ${fromDate}::date AND ${toDate}::date) AS assessments_in_period,
               (SELECT count(*)::bigint FROM member_workout_plans mwp
                 WHERE mwp.assigned_by = t.id
                   AND mwp.start_date BETWEEN ${fromDate}::date AND ${toDate}::date) AS plan_assignments_in_period
        FROM trainers t
        JOIN staff_profiles sp ON sp.user_id = t.user_id
        JOIN users u ON u.id = sp.user_id
        ORDER BY active_members DESC, t.id ASC
      `;

      let totalActiveMembers = 0;
      let totalAssessments = 0;

      const formattedRows = rows.map((r): ReportCell[] => {
        const am = Number(r.active_members);
        const asmt = Number(r.assessments_in_period);
        totalActiveMembers += am;
        totalAssessments += asmt;
        return [
          r.trainer_id.toString(),
          r.trainer_name,
          r.specialization,
          r.is_active,
          am,
          Number(r.active_plans),
          asmt,
          Number(r.plan_assignments_in_period),
        ];
      });

      return {
        name: "trainer-performance",
        from,
        to,
        columns: [
          "trainer_id",
          "trainer_name",
          "specialization",
          "is_active",
          "active_members",
          "active_plans",
          "assessments_in_period",
          "plan_assignments_in_period",
        ],
        rows: formattedRows,
        totals: {
          total_trainers: rows.length,
          total_active_members: totalActiveMembers,
          total_assessments: totalAssessments,
        },
      };
    }

    case "workout-completion": {
      const rows = await prisma.$queryRaw<
        Array<{
          session_date: Date;
          total_sessions: bigint;
          completed_sessions: bigint;
          in_progress_sessions: bigint;
          abandoned_sessions: bigint;
          avg_duration_seconds: unknown;
        }>
      >`
        SELECT session_date,
               count(*)::bigint AS total_sessions,
               count(*) FILTER (WHERE status = 'completed')::bigint AS completed_sessions,
               count(*) FILTER (WHERE status = 'in_progress')::bigint AS in_progress_sessions,
               count(*) FILTER (WHERE status = 'abandoned')::bigint AS abandoned_sessions,
               ROUND(AVG(duration_seconds) FILTER (WHERE status = 'completed'), 0) AS avg_duration_seconds
        FROM workout_sessions
        WHERE session_date BETWEEN ${fromDate}::date AND ${toDate}::date
        GROUP BY session_date
        ORDER BY session_date ASC
      `;

      let totalSessions = 0;
      let completedSessions = 0;

      const formattedRows = rows.map((r): ReportCell[] => {
        const tot = Number(r.total_sessions);
        const comp = Number(r.completed_sessions);
        totalSessions += tot;
        completedSessions += comp;
        const avgMin =
          r.avg_duration_seconds !== null && r.avg_duration_seconds !== undefined
            ? Math.round(Number(r.avg_duration_seconds) / 60)
            : null;
        return [
          formatDateOnly(r.session_date),
          tot,
          comp,
          Number(r.in_progress_sessions),
          Number(r.abandoned_sessions),
          avgMin,
        ];
      });

      const completionRatePct =
        totalSessions > 0
          ? Number(((completedSessions * 100) / totalSessions).toFixed(1))
          : 0;

      return {
        name: "workout-completion",
        from,
        to,
        columns: [
          "date",
          "total_sessions",
          "completed_sessions",
          "in_progress_sessions",
          "abandoned_sessions",
          "avg_duration_minutes",
        ],
        rows: formattedRows,
        totals: {
          total_sessions: totalSessions,
          completed_sessions: completedSessions,
          completion_rate_pct: completionRatePct,
        },
      };
    }

    case "consistency": {
      const rows = await prisma.$queryRaw<
        Array<{
          membership_code: string;
          member_name: string;
          completed_sessions: bigint;
          active_days: bigint;
          last_workout_date: Date;
          planned_days_per_week: number | null;
        }>
      >`
        SELECT m.membership_code,
               u.full_name AS member_name,
               count(ws.id)::bigint AS completed_sessions,
               count(DISTINCT ws.session_date)::bigint AS active_days,
               max(ws.session_date) AS last_workout_date,
               wp.days_per_week AS planned_days_per_week
        FROM workout_sessions ws
        JOIN members m ON m.id = ws.member_id
        JOIN users u ON u.id = m.user_id
        LEFT JOIN member_workout_plans mwp
          ON mwp.member_id = m.id AND mwp.status = 'active'
        LEFT JOIN workout_plans wp ON wp.id = mwp.plan_id
        WHERE ws.status = 'completed'
          AND ws.session_date BETWEEN ${fromDate}::date AND ${toDate}::date
        GROUP BY m.id, m.membership_code, u.full_name, wp.days_per_week
        ORDER BY completed_sessions DESC, last_workout_date DESC
        LIMIT ${MAX_REPORT_ROWS}
      `;

      let totalCompleted = 0;
      const formattedRows = rows.map((r): ReportCell[] => {
        const comp = Number(r.completed_sessions);
        totalCompleted += comp;
        return [
          r.membership_code,
          r.member_name,
          comp,
          Number(r.active_days),
          formatDateOnly(r.last_workout_date),
          r.planned_days_per_week,
        ];
      });

      return {
        name: "consistency",
        from,
        to,
        columns: [
          "membership_code",
          "member_name",
          "completed_sessions",
          "active_days",
          "last_workout_date",
          "planned_days_per_week",
        ],
        rows: formattedRows,
        totals: {
          active_members_with_sessions: rows.length,
          total_completed_sessions: totalCompleted,
        },
      };
    }

    case "measurement-changes": {
      const rows = await prisma.$queryRaw<
        Array<{
          membership_code: string;
          member_name: string;
          entries_count: bigint;
          first_measured_on: Date;
          last_measured_on: Date;
          start_weight_kg: unknown;
          latest_weight_kg: unknown;
          start_body_fat_pct: unknown;
          latest_body_fat_pct: unknown;
        }>
      >`
        WITH scoped AS (
          SELECT bm.member_id,
                 bm.measured_on,
                 bm.weight_kg,
                 bm.body_fat_pct,
                 ROW_NUMBER() OVER (PARTITION BY bm.member_id ORDER BY bm.measured_on ASC, bm.id ASC) AS rn_asc,
                 ROW_NUMBER() OVER (PARTITION BY bm.member_id ORDER BY bm.measured_on DESC, bm.id DESC) AS rn_desc
          FROM body_measurements bm
          WHERE bm.measured_on BETWEEN ${fromDate}::date AND ${toDate}::date
        )
        SELECT m.membership_code,
               u.full_name AS member_name,
               count(*)::bigint AS entries_count,
               min(s.measured_on) AS first_measured_on,
               max(s.measured_on) AS last_measured_on,
               MAX(s.weight_kg) FILTER (WHERE s.rn_asc = 1) AS start_weight_kg,
               MAX(s.weight_kg) FILTER (WHERE s.rn_desc = 1) AS latest_weight_kg,
               MAX(s.body_fat_pct) FILTER (WHERE s.rn_asc = 1) AS start_body_fat_pct,
               MAX(s.body_fat_pct) FILTER (WHERE s.rn_desc = 1) AS latest_body_fat_pct
        FROM scoped s
        JOIN members m ON m.id = s.member_id
        JOIN users u ON u.id = m.user_id
        GROUP BY m.id, m.membership_code, u.full_name
        ORDER BY last_measured_on DESC, m.id ASC
        LIMIT ${MAX_REPORT_ROWS}
      `;

      let totalEntries = 0;
      const formattedRows = rows.map((r): ReportCell[] => {
        const cnt = Number(r.entries_count);
        totalEntries += cnt;

        const sw =
          r.start_weight_kg !== null && r.start_weight_kg !== undefined
            ? Number(r.start_weight_kg)
            : null;
        const lw =
          r.latest_weight_kg !== null && r.latest_weight_kg !== undefined
            ? Number(r.latest_weight_kg)
            : null;
        const wDelta =
          sw !== null && lw !== null ? Number((lw - sw).toFixed(2)) : null;

        const sbf =
          r.start_body_fat_pct !== null && r.start_body_fat_pct !== undefined
            ? Number(r.start_body_fat_pct)
            : null;
        const lbf =
          r.latest_body_fat_pct !== null && r.latest_body_fat_pct !== undefined
            ? Number(r.latest_body_fat_pct)
            : null;
        const bfDelta =
          sbf !== null && lbf !== null ? Number((lbf - sbf).toFixed(1)) : null;

        return [
          r.membership_code,
          r.member_name,
          cnt,
          formatDateOnly(r.first_measured_on),
          formatDateOnly(r.last_measured_on),
          sw,
          lw,
          wDelta,
          sbf,
          lbf,
          bfDelta,
        ];
      });

      return {
        name: "measurement-changes",
        from,
        to,
        columns: [
          "membership_code",
          "member_name",
          "entries_count",
          "first_measured_on",
          "last_measured_on",
          "start_weight_kg",
          "latest_weight_kg",
          "weight_change_kg",
          "start_body_fat_pct",
          "latest_body_fat_pct",
          "body_fat_change_pct",
        ],
        rows: formattedRows,
        totals: {
          members_measured: rows.length,
          total_entries: totalEntries,
        },
      };
    }
  }
}
