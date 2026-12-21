"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
    DataTable,
    EmptyState,
    MoneyText,
    PageHeader,
    type DataTableColumn,
    type DataTablePagination,
} from "@/components/ui";
import { ApiClientError } from "@/lib/api/errors";
import { fetchPaginatedViaProxy } from "@/lib/finance/helpers";
import type { OutstandingBalanceItem } from "@/lib/finance/types";
import { en } from "@/messages/en";
import { FinanceSubNav } from "./FinanceSubNav";

export interface OutstandingBalancesClientProps {
    canViewFinance: boolean;
    canManageExpenses: boolean;
}

export function OutstandingBalancesClient({
    canViewFinance,
    canManageExpenses,
}: OutstandingBalancesClientProps) {
    const copy = en.finance.outstanding;
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(20);
    const [rows, setRows] = useState<OutstandingBalanceItem[]>([]);
    const [pagination, setPagination] = useState<DataTablePagination>({
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 1,
    });
    const [isLoading, setIsLoading] = useState(canViewFinance);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [refreshTick, setRefreshTick] = useState(0);

    const triggerReload = useCallback(() => {
        setRefreshTick((t) => t + 1);
    }, []);

    useEffect(() => {
        if (!canViewFinance) return;

        const controller = new AbortController();
        let active = true;

        async function load() {
            setIsLoading(true);
            setErrorMessage(null);
            try {
                const result = await fetchPaginatedViaProxy<OutstandingBalanceItem>(
                    "finance/outstanding",
                    { page, limit },
                    controller.signal,
                );
                if (!active) return;
                setRows(result.items);
                setPagination(result.pagination);
            } catch (caught) {
                if (!active || controller.signal.aborted) return;
                setErrorMessage(
                    caught instanceof ApiClientError
                        ? caught.message
                        : en.auth.errors.UNKNOWN_ERROR,
                );
            } finally {
                if (active) setIsLoading(false);
            }
        }

        void load();
        return () => {
            active = false;
            controller.abort();
        };
    }, [canViewFinance, page, limit, refreshTick]);

    const columns = useMemo<readonly DataTableColumn<OutstandingBalanceItem>[]>(
        () => [
            {
                key: "member",
                header: copy.columns.member,
                renderCell: (row) => (
                    <div className="min-w-[180px]">
                        <Link
                            href={`/members/${row.member.id}`}
                            className="font-semibold text-[var(--gms-brand-primary)] hover:underline"
                        >
                            {row.member.full_name}
                        </Link>
                        <p className="text-xs tabular-nums text-[var(--gms-text-secondary)]">
                            {row.member.membership_code} · {row.member.phone}
                        </p>
                    </div>
                ),
            },
            {
                key: "price_charged",
                header: copy.columns.priceCharged,
                align: "right",
                renderCell: (row) => <MoneyText amount={row.price_charged} />,
            },
            {
                key: "collected",
                header: copy.columns.collected,
                align: "right",
                renderCell: (row) => <MoneyText amount={row.collected} />,
            },
            {
                key: "awaiting_verification",
                header: copy.columns.awaiting,
                align: "right",
                renderCell: (row) => <MoneyText amount={row.awaiting_verification} />,
            },
            {
                key: "outstanding",
                header: copy.columns.outstanding,
                align: "right",
                renderCell: (row) => (
                    <MoneyText
                        amount={row.outstanding}
                        className="font-semibold text-[var(--gms-status-danger-text)]"
                    />
                ),
            },
            {
                key: "not_yet_paid",
                header: copy.columns.notYetPaid,
                align: "right",
                renderCell: (row) => <MoneyText amount={row.not_yet_paid} />,
            },
            {
                key: "end_date",
                header: copy.columns.endsOn,
                renderCell: (row) => <span className="tabular-nums">{row.end_date}</span>,
            },
        ],
        [copy],
    );

    if (!canViewFinance) {
        return (
            <div className="space-y-6">
                <PageHeader
                    title={copy.title}
                    subtitle={copy.subtitle}
                    breadcrumbs={[
                        { label: en.finance.breadcrumbHome, href: "/" },
                        { label: en.finance.overview.title, href: "/finance" },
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

    return (
        <div className="space-y-6">
            <PageHeader
                title={copy.title}
                subtitle={copy.subtitle}
                breadcrumbs={[
                    { label: en.finance.breadcrumbHome, href: "/" },
                    { label: en.finance.overview.title, href: "/finance" },
                    { label: copy.title },
                ]}
                actions={
                    <Link
                        href="/payments"
                        className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--gms-brand-primary-hover)]"
                    >
                        {copy.collectButton}
                    </Link>
                }
            />

            <FinanceSubNav
                canViewFinance={canViewFinance}
                canManageExpenses={canManageExpenses}
            />

            <DataTable
                columns={columns}
                rows={rows}
                getRowKey={(row) => row.membership_id}
                isLoading={isLoading}
                errorMessage={errorMessage}
                onRetry={triggerReload}
                emptyTitle={copy.emptyTitle}
                emptyDescription={copy.emptyDescription}
                pagination={pagination}
                onPageChange={(nextPage) => setPage(nextPage)}
                onLimitChange={(nextLimit) => {
                    setLimit(nextLimit);
                    setPage(1);
                }}
            />
        </div>
    );
}