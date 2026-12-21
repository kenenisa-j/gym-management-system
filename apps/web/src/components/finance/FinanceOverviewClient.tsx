"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
    EmptyState,
    ErrorState,
    MoneyText,
    PageHeader,
} from "@/components/ui";
import { useApiQuery } from "@/hooks/useApiQuery";
import {
    computeBarPercent,
    formatMonthShort,
    getAddisTodayIso,
    getPeriodDateRange,
    isValidDateRange,
    signedMoneyToCents,
} from "@/lib/finance/helpers";
import type {
    FinanceMonthlyRow,
    FinancePeriodPreset,
    FinanceSummary,
} from "@/lib/finance/types";
import { en } from "@/messages/en";
import { FinanceSubNav } from "./FinanceSubNav";

export interface FinanceOverviewClientProps {
    canViewFinance: boolean;
    canManageExpenses: boolean;
}

const PRESETS: readonly FinancePeriodPreset[] = [
    "today",
    "thisWeek",
    "thisMonth",
    "thisYear",
    "custom",
];

function getBreakdownLabel(
    key: string,
    dictionary: Record<string, string>,
): string {
    return dictionary[key] ?? key.replaceAll("_", " ");
}

export function FinanceOverviewClient({
    canViewFinance,
    canManageExpenses,
}: FinanceOverviewClientProps) {
    const copy = en.finance.overview;
    const todayIso = useMemo(() => getAddisTodayIso(), []);
    const initialRange = useMemo(
        () => getPeriodDateRange("thisMonth", todayIso),
        [todayIso],
    );
    const currentYear = Number(todayIso.slice(0, 4));

    const [preset, setPreset] = useState<FinancePeriodPreset>("thisMonth");
    const [appliedRange, setAppliedRange] = useState(initialRange);
    const [draftFrom, setDraftFrom] = useState(initialRange.from);
    const [draftTo, setDraftTo] = useState(initialRange.to);
    const [rangeError, setRangeError] = useState<string | null>(null);
    const [selectedYear, setSelectedYear] = useState(currentYear);

    const summaryQuery = useApiQuery<FinanceSummary>({
        path: `finance/summary?from=${encodeURIComponent(appliedRange.from)}&to=${encodeURIComponent(appliedRange.to)}`,
        enabled: canViewFinance,
    });

    const monthlyQuery = useApiQuery<FinanceMonthlyRow[]>({
        path: `finance/monthly?year=${selectedYear}`,
        enabled: canViewFinance,
    });

    const yearOptions = useMemo(
        () => [currentYear, currentYear - 1, currentYear - 2, currentYear - 3],
        [currentYear],
    );

    const monthlyRows = useMemo(
        () => (Array.isArray(monthlyQuery.data) ? monthlyQuery.data : []),
        [monthlyQuery.data],
    );

    const maxMonthlyCents = useMemo(() => {
        let max = BigInt(0);
        for (const row of monthlyRows) {
            const rev = signedMoneyToCents(row.revenue);
            const out =
                signedMoneyToCents(row.expenses) + signedMoneyToCents(row.refunds);
            if (rev > max) max = rev;
            if (out > max) max = out;
        }
        return max;
    }, [monthlyRows]);

    const byTypeEntries = useMemo(() => {
        const entries = Object.entries(summaryQuery.data?.by_type ?? {});
        return entries.sort((a, b) => {
            const diff = signedMoneyToCents(b[1]) - signedMoneyToCents(a[1]);
            return diff > BigInt(0) ? 1 : diff < BigInt(0) ? -1 : 0;
        });
    }, [summaryQuery.data]);

    const byMethodEntries = useMemo(() => {
        const entries = Object.entries(summaryQuery.data?.by_method ?? {});
        return entries.sort((a, b) => {
            const diff = signedMoneyToCents(b[1]) - signedMoneyToCents(a[1]);
            return diff > BigInt(0) ? 1 : diff < BigInt(0) ? -1 : 0;
        });
    }, [summaryQuery.data]);

    function handlePresetClick(nextPreset: FinancePeriodPreset) {
        setPreset(nextPreset);
        setRangeError(null);
        if (nextPreset === "custom") return;
        const nextRange = getPeriodDateRange(nextPreset, todayIso);
        setDraftFrom(nextRange.from);
        setDraftTo(nextRange.to);
        setAppliedRange(nextRange);
    }

    function handleApplyCustomRange() {
        if (!isValidDateRange(draftFrom, draftTo)) {
            setRangeError(copy.invalidRange);
            return;
        }
        setRangeError(null);
        setAppliedRange({ from: draftFrom, to: draftTo });
    }

    if (!canViewFinance) {
        return (
            <div className="space-y-6">
                <PageHeader
                    title={copy.title}
                    subtitle={copy.subtitle}
                    breadcrumbs={[
                        { label: en.finance.breadcrumbHome, href: "/" },
                        { label: copy.title },
                    ]}
                />
                <FinanceSubNav
                    canViewFinance={false}
                    canManageExpenses={canManageExpenses}
                />
                <EmptyState
                    title={en.finance.restricted.title}
                    description={en.finance.restricted.financeDescription}
                />
            </div>
        );
    }

    const netProfitCents = signedMoneyToCents(summaryQuery.data?.net_profit);
    const revenueTotalCents = signedMoneyToCents(summaryQuery.data?.revenue);

    return (
        <div className="space-y-6">
            <PageHeader
                title={copy.title}
                subtitle={copy.subtitle}
                breadcrumbs={[
                    { label: en.finance.breadcrumbHome, href: "/" },
                    { label: copy.title },
                ]}
            />

            <FinanceSubNav
                canViewFinance={canViewFinance}
                canManageExpenses={canManageExpenses}
            />

            {/* Period selector */}
            <section className="space-y-3 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4">
                <div className="flex flex-wrap items-center gap-2">
                    {PRESETS.map((item) => (
                        <button
                            key={item}
                            type="button"
                            onClick={() => handlePresetClick(item)}
                            className={`min-h-[36px] rounded-xl px-3.5 text-sm font-medium transition-colors ${preset === item
                                    ? "bg-[var(--gms-brand-primary)] text-white"
                                    : "border border-[var(--gms-border)] text-[var(--gms-text-secondary)] hover:bg-[var(--gms-bg-surface-hover)]"
                                }`}
                        >
                            {copy.presets[item]}
                        </button>
                    ))}
                </div>

                {preset === "custom" ? (
                    <div className="flex flex-wrap items-end gap-3 pt-1">
                        <label className="space-y-1 text-xs font-medium text-[var(--gms-text-secondary)]">
                            <span>{copy.fromLabel}</span>
                            <input
                                type="date"
                                value={draftFrom}
                                onChange={(e) => setDraftFrom(e.target.value)}
                                className="block min-h-[40px] rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-3 text-sm text-[var(--gms-text-primary)]"
                            />
                        </label>
                        <label className="space-y-1 text-xs font-medium text-[var(--gms-text-secondary)]">
                            <span>{copy.toLabel}</span>
                            <input
                                type="date"
                                value={draftTo}
                                onChange={(e) => setDraftTo(e.target.value)}
                                className="block min-h-[40px] rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-3 text-sm text-[var(--gms-text-primary)]"
                            />
                        </label>
                        <button
                            type="button"
                            onClick={handleApplyCustomRange}
                            className="min-h-[40px] rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--gms-brand-primary-hover)]"
                        >
                            {copy.applyRange}
                        </button>
                        {rangeError ? (
                            <p role="alert" className="text-xs text-[var(--gms-status-danger)]">
                                {rangeError}
                            </p>
                        ) : null}
                    </div>
                ) : (
                    <p className="text-xs tabular-nums text-[var(--gms-text-secondary)]">
                        {appliedRange.from} — {appliedRange.to}
                    </p>
                )}
            </section>

            {/* Summary KPIs */}
            {summaryQuery.isLoading ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                    {Array.from({ length: 5 }).map((_, idx) => (
                        <div
                            key={idx}
                            className="h-24 animate-pulse rounded-2xl bg-[var(--gms-bg-surface-hover)]"
                        />
                    ))}
                </div>
            ) : summaryQuery.errorMessage ? (
                <ErrorState
                    message={summaryQuery.errorMessage}
                    onRetry={() => {
                        void summaryQuery.refetch();
                    }}
                    compact
                />
            ) : summaryQuery.data ? (
                <>
                    <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                        <article className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4">
                            <p className="text-xs font-medium text-[var(--gms-text-secondary)]">
                                {copy.cards.revenue}
                            </p>
                            <p className="mt-2 text-xl font-bold text-[var(--gms-status-positive-text)]">
                                <MoneyText amount={summaryQuery.data.revenue} />
                            </p>
                        </article>

                        <article className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4">
                            <p className="text-xs font-medium text-[var(--gms-text-secondary)]">
                                {copy.cards.refunds}
                            </p>
                            <p className="mt-2 text-xl font-bold text-[var(--gms-text-primary)]">
                                <MoneyText amount={summaryQuery.data.refunds} />
                            </p>
                        </article>

                        <article className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4">
                            <p className="text-xs font-medium text-[var(--gms-text-secondary)]">
                                {copy.cards.expenses}
                            </p>
                            <p className="mt-2 text-xl font-bold text-[var(--gms-text-primary)]">
                                <MoneyText amount={summaryQuery.data.expenses} />
                            </p>
                        </article>

                        <article className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4">
                            <p className="text-xs font-medium text-[var(--gms-text-secondary)]">
                                {copy.cards.netProfit}
                            </p>
                            <p
                                className={`mt-2 text-xl font-bold ${netProfitCents < BigInt(0)
                                        ? "text-[var(--gms-status-danger-text)]"
                                        : "text-[var(--gms-status-positive-text)]"
                                    }`}
                            >
                                <MoneyText amount={summaryQuery.data.net_profit} />
                            </p>
                        </article>

                        <article className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4">
                            <p className="text-xs font-medium text-[var(--gms-text-secondary)]">
                                {copy.cards.pending}
                            </p>
                            <p className="mt-2 text-xl font-bold text-[var(--gms-text-primary)]">
                                <MoneyText amount={summaryQuery.data.pending_amount} />
                            </p>
                            <p className="mt-1 text-xs tabular-nums text-[var(--gms-text-secondary)]">
                                {summaryQuery.data.pending_count}{" "}
                                {copy.cards.pendingCountSuffix}
                            </p>
                            <Link
                                href="/payments"
                                className="mt-1 inline-block text-xs font-semibold text-[var(--gms-brand-primary)] hover:underline"
                            >
                                {copy.cards.viewPendingLink}
                            </Link>
                        </article>
                    </section>

                    {/* Breakdown by type & method */}
                    <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <article className="space-y-3 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5">
                            <h2 className="text-sm font-semibold">
                                {copy.breakdown.byTypeHeading}
                            </h2>
                            {byTypeEntries.length === 0 ? (
                                <p className="text-sm text-[var(--gms-text-secondary)]">
                                    {copy.breakdown.empty}
                                </p>
                            ) : (
                                <ul className="space-y-2.5">
                                    {byTypeEntries.map(([key, amount]) => {
                                        const pct = computeBarPercent(
                                            signedMoneyToCents(amount),
                                            revenueTotalCents,
                                        );
                                        return (
                                            <li key={key} className="space-y-1">
                                                <div className="flex items-center justify-between text-sm">
                                                    <span className="capitalize text-[var(--gms-text-secondary)]">
                                                        {getBreakdownLabel(key, en.finance.paymentTypes)}
                                                    </span>
                                                    <MoneyText amount={amount} className="font-semibold" />
                                                </div>
                                                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--gms-bg-surface-hover)]">
                                                    <div
                                                        className="h-full rounded-full bg-[var(--gms-brand-primary)]"
                                                        style={{ width: `${pct}%` }}
                                                    />
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </article>

                        <article className="space-y-3 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5">
                            <h2 className="text-sm font-semibold">
                                {copy.breakdown.byMethodHeading}
                            </h2>
                            {byMethodEntries.length === 0 ? (
                                <p className="text-sm text-[var(--gms-text-secondary)]">
                                    {copy.breakdown.empty}
                                </p>
                            ) : (
                                <ul className="space-y-2.5">
                                    {byMethodEntries.map(([key, amount]) => {
                                        const pct = computeBarPercent(
                                            signedMoneyToCents(amount),
                                            revenueTotalCents,
                                        );
                                        return (
                                            <li key={key} className="space-y-1">
                                                <div className="flex items-center justify-between text-sm">
                                                    <span className="capitalize text-[var(--gms-text-secondary)]">
                                                        {getBreakdownLabel(key, en.finance.paymentMethods)}
                                                    </span>
                                                    <MoneyText amount={amount} className="font-semibold" />
                                                </div>
                                                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--gms-bg-surface-hover)]">
                                                    <div
                                                        className="h-full rounded-full bg-[var(--gms-status-positive)]"
                                                        style={{ width: `${pct}%` }}
                                                    />
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </article>
                    </section>
                </>
            ) : null}

            {/* Monthly CSS chart + table */}
            <section className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-base font-semibold">{copy.monthly.heading}</h2>
                        <div className="mt-1 flex flex-wrap gap-4 text-xs text-[var(--gms-text-secondary)]">
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-2.5 w-2.5 rounded-sm bg-[var(--gms-status-positive)]" />
                                {copy.monthly.legendRevenue}
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-2.5 w-2.5 rounded-sm bg-[var(--gms-status-danger)]" />
                                {copy.monthly.legendExpenses}
                            </span>
                        </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs font-medium text-[var(--gms-text-secondary)]">
                        <span>{copy.monthly.yearLabel}</span>
                        <select
                            value={selectedYear}
                            onChange={(e) => setSelectedYear(Number(e.target.value))}
                            className="min-h-[38px] rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-3 text-sm text-[var(--gms-text-primary)]"
                        >
                            {yearOptions.map((yr) => (
                                <option key={yr} value={yr}>
                                    {yr}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>

                {monthlyQuery.isLoading ? (
                    <div className="h-48 animate-pulse rounded-xl bg-[var(--gms-bg-surface-hover)]" />
                ) : monthlyQuery.errorMessage ? (
                    <ErrorState
                        message={monthlyQuery.errorMessage}
                        onRetry={() => {
                            void monthlyQuery.refetch();
                        }}
                        compact
                    />
                ) : monthlyRows.length === 0 ? (
                    <EmptyState
                        title={copy.monthly.emptyTitle}
                        description={copy.monthly.emptyDescription}
                    />
                ) : (
                    <div className="space-y-6">
                        <div className="space-y-3">
                            {monthlyRows.map((row) => {
                                const revCents = signedMoneyToCents(row.revenue);
                                const outCents =
                                    signedMoneyToCents(row.expenses) +
                                    signedMoneyToCents(row.refunds);
                                const revPct = computeBarPercent(revCents, maxMonthlyCents);
                                const outPct = computeBarPercent(outCents, maxMonthlyCents);

                                return (
                                    <div
                                        key={row.month}
                                        className="grid grid-cols-[56px_1fr] items-center gap-3"
                                    >
                                        <span className="text-xs font-semibold tabular-nums text-[var(--gms-text-secondary)]">
                                            {formatMonthShort(row.month)}
                                        </span>
                                        <div className="space-y-1">
                                            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--gms-bg-surface-hover)]">
                                                <div
                                                    className="h-full rounded-full bg-[var(--gms-status-positive)]"
                                                    style={{ width: `${revPct}%` }}
                                                />
                                            </div>
                                            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--gms-bg-surface-hover)]">
                                                <div
                                                    className="h-full rounded-full bg-[var(--gms-status-danger)]"
                                                    style={{ width: `${outPct}%` }}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                                <thead>
                                    <tr className="border-b border-[var(--gms-border)] text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                        <th className="py-2.5 pr-4">{copy.monthly.columns.month}</th>
                                        <th className="px-4 py-2.5 text-right">
                                            {copy.monthly.columns.revenue}
                                        </th>
                                        <th className="px-4 py-2.5 text-right">
                                            {copy.monthly.columns.refunds}
                                        </th>
                                        <th className="px-4 py-2.5 text-right">
                                            {copy.monthly.columns.expenses}
                                        </th>
                                        <th className="py-2.5 pl-4 text-right">
                                            {copy.monthly.columns.netProfit}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--gms-border)]">
                                    {monthlyRows.map((row) => {
                                        const rowNetCents = signedMoneyToCents(row.net_profit);
                                        return (
                                            <tr key={row.month}>
                                                <td className="py-2.5 pr-4 font-medium tabular-nums">
                                                    {formatMonthShort(row.month)} {row.month.slice(0, 4)}
                                                </td>
                                                <td className="px-4 py-2.5 text-right">
                                                    <MoneyText amount={row.revenue} />
                                                </td>
                                                <td className="px-4 py-2.5 text-right">
                                                    <MoneyText amount={row.refunds} />
                                                </td>
                                                <td className="px-4 py-2.5 text-right">
                                                    <MoneyText amount={row.expenses} />
                                                </td>
                                                <td
                                                    className={`py-2.5 pl-4 text-right font-semibold ${rowNetCents < BigInt(0)
                                                            ? "text-[var(--gms-status-danger-text)]"
                                                            : "text-[var(--gms-status-positive-text)]"
                                                        }`}
                                                >
                                                    <MoneyText amount={row.net_profit} />
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </section>
        </div>
    );
}