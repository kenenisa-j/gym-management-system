"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
    DataTable,
    PageHeader,
    StatusBadge,
    type DataTableColumn,
    type SortDirection,
} from "@/components/ui";
import { useApiQuery } from "@/hooks/useApiQuery";
import { formatPhoneDisplay } from "@/lib/format/phone";
import type {
    AccountStatus,
    MemberComputedStatus,
    MemberGender,
    MemberSortBy,
    MemberSummary,
    PaginatedMembersData,
} from "@/lib/members/types";
import { en } from "@/messages/en";

export interface MembersDirectoryClientProps {
    canWrite: boolean;
}

const COMPUTED_STATUS_OPTIONS: readonly MemberComputedStatus[] = [
    "active",
    "expired",
    "frozen",
    "suspended",
    "inactive",
];

const ACCOUNT_STATUS_OPTIONS: readonly AccountStatus[] = [
    "active",
    "disabled",
];

const GENDER_OPTIONS: readonly MemberGender[] = ["male", "female", "other"];

const DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Addis_Ababa",
    day: "2-digit",
    month: "short",
    year: "numeric",
});

function formatAddisDate(value: string | null | undefined): string {
    if (!value) {
        return en.ui.common.emptyValue;
    }
    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? `${value}T12:00:00Z`
        : value;
    const parsed = new Date(normalized);
    if (Number.isNaN(parsed.getTime())) {
        return en.ui.common.emptyValue;
    }
    return DATE_FORMATTER.format(parsed);
}

function getInitials(fullName: string): string {
    const parts = fullName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function MembersDirectoryClient({
    canWrite,
}: MembersDirectoryClientProps) {
    const router = useRouter();

    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(20);
    const [sortBy, setSortBy] = useState<MemberSortBy>("createdAt");
    const [sortOrder, setSortOrder] = useState<SortDirection>("desc");

    const [searchInput, setSearchInput] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<MemberComputedStatus | "">(
        "",
    );
    const [accountFilter, setAccountFilter] = useState<AccountStatus | "">("");
    const [genderFilter, setGenderFilter] = useState<MemberGender | "">("");

    useEffect(() => {
        const trimmed = searchInput.trim();
        if (trimmed === debouncedSearch) {
            return;
        }
        const timer = window.setTimeout(() => {
            setDebouncedSearch(trimmed);
            setPage(1);
        }, 300);

        return () => {
            window.clearTimeout(timer);
        };
    }, [searchInput, debouncedSearch]);

    const queryParams = useMemo(
        () => ({
            page,
            limit,
            sortBy,
            sortOrder,
            search: debouncedSearch || undefined,
            status: statusFilter || undefined,
            accountStatus: accountFilter || undefined,
            gender: genderFilter || undefined,
        }),
        [
            page,
            limit,
            sortBy,
            sortOrder,
            debouncedSearch,
            statusFilter,
            accountFilter,
            genderFilter,
        ],
    );

    const { data, isLoading, errorMessage, refetch } =
        useApiQuery<PaginatedMembersData>({
            path: "members",
            query: queryParams,
        });

    const hasActiveFilters = Boolean(
        searchInput.trim() || statusFilter || accountFilter || genderFilter,
    );

    function handleClearFilters() {
        setSearchInput("");
        setDebouncedSearch("");
        setStatusFilter("");
        setAccountFilter("");
        setGenderFilter("");
        setPage(1);
    }

    function handleSortChange(nextSortKey: string, nextOrder: SortDirection) {
        setSortBy(nextSortKey as MemberSortBy);
        setSortOrder(nextOrder);
        setPage(1);
    }

    const columns = useMemo<readonly DataTableColumn<MemberSummary>[]>(
        () => [
            {
                key: "membershipCode",
                header: en.members.list.columns.code,
                sortKey: "membershipCode",
                renderCell: (row) => (
                    <span className="font-mono text-xs font-semibold text-[var(--gms-brand-primary)]">
                        {row.membershipCode}
                    </span>
                ),
            },
            {
                key: "fullName",
                header: en.members.list.columns.member,
                sortKey: "fullName",
                renderCell: (row) => (
                    <div className="flex min-w-[180px] items-center gap-3">
                        <span
                            aria-hidden="true"
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--gms-brand-primary-soft)] text-xs font-semibold text-[var(--gms-brand-primary)]"
                        >
                            {getInitials(row.fullName)}
                        </span>
                        <div className="min-w-0">
                            <p className="truncate font-medium text-[var(--gms-text-primary)]">
                                {row.fullName}
                            </p>
                            <p className="text-xs text-[var(--gms-text-secondary)]">
                                {row.activatedAt
                                    ? en.members.list.activated
                                    : en.members.list.notActivated}
                            </p>
                        </div>
                    </div>
                ),
            },
            {
                key: "contact",
                header: en.members.list.columns.contact,
                renderCell: (row) => (
                    <div className="min-w-[150px] space-y-0.5">
                        <p className="tabular-nums text-[var(--gms-text-primary)]">
                            {formatPhoneDisplay(row.phone)}
                        </p>
                        {row.email ? (
                            <p className="truncate text-xs text-[var(--gms-text-secondary)]">
                                {row.email}
                            </p>
                        ) : null}
                    </div>
                ),
            },
            {
                key: "computedStatus",
                header: en.members.list.columns.status,
                renderCell: (row) => {
                    if (row.computedStatus) {
                        return <StatusBadge status={row.computedStatus} />;
                    }
                    if (row.neverHadMembership) {
                        return (
                            <StatusBadge
                                status="none"
                                label={en.members.list.noMembership}
                                tone="neutral"
                            />
                        );
                    }
                    return (
                        <span className="text-[var(--gms-text-muted)]">
                            {en.ui.common.emptyValue}
                        </span>
                    );
                },
            },
            {
                key: "membershipEndDate",
                header: en.members.list.columns.membershipEnd,
                renderCell: (row) => (
                    <span className="whitespace-nowrap tabular-nums text-[var(--gms-text-secondary)]">
                        {formatAddisDate(row.membershipEndDate)}
                    </span>
                ),
            },
            {
                key: "registeredOn",
                header: en.members.list.columns.registeredOn,
                sortKey: "registeredOn",
                renderCell: (row) => (
                    <span className="whitespace-nowrap tabular-nums text-[var(--gms-text-secondary)]">
                        {formatAddisDate(row.registeredOn)}
                    </span>
                ),
            },
            {
                key: "accountStatus",
                header: en.members.list.columns.account,
                renderCell: (row) => (
                    <StatusBadge
                        status={row.accountStatus}
                        tone={row.accountStatus === "active" ? "positive" : "danger"}
                    />
                ),
            },
        ],
        [],
    );

    const filters = (
        <>
            <select
                aria-label={en.members.list.filters.statusAriaLabel}
                value={statusFilter}
                onChange={(event) => {
                    setStatusFilter(event.target.value as MemberComputedStatus | "");
                    setPage(1);
                }}
                className="h-10 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm text-[var(--gms-text-primary)] focus:border-[var(--gms-brand-primary)] focus:outline-none"
            >
                <option value="">{en.members.list.filters.allStatuses}</option>
                {COMPUTED_STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                        {en.ui.statuses[status]}
                    </option>
                ))}
            </select>

            <select
                aria-label={en.members.list.filters.accountAriaLabel}
                value={accountFilter}
                onChange={(event) => {
                    setAccountFilter(event.target.value as AccountStatus | "");
                    setPage(1);
                }}
                className="h-10 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm text-[var(--gms-text-primary)] focus:border-[var(--gms-brand-primary)] focus:outline-none"
            >
                <option value="">{en.members.list.filters.allAccounts}</option>
                {ACCOUNT_STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                        {en.ui.statuses[status]}
                    </option>
                ))}
            </select>

            <select
                aria-label={en.members.list.filters.genderAriaLabel}
                value={genderFilter}
                onChange={(event) => {
                    setGenderFilter(event.target.value as MemberGender | "");
                    setPage(1);
                }}
                className="h-10 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm text-[var(--gms-text-primary)] focus:border-[var(--gms-brand-primary)] focus:outline-none"
            >
                <option value="">{en.members.list.filters.allGenders}</option>
                {GENDER_OPTIONS.map((gender) => (
                    <option key={gender} value={gender}>
                        {en.members.list.filters[gender]}
                    </option>
                ))}
            </select>

            {hasActiveFilters ? (
                <button
                    type="button"
                    onClick={handleClearFilters}
                    className="inline-flex h-10 items-center rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-3 text-sm font-medium text-[var(--gms-text-secondary)] transition hover:bg-[var(--gms-bg-surface-hover)] hover:text-[var(--gms-text-primary)]"
                >
                    {en.members.list.filters.clearFilters}
                </button>
            ) : null}
        </>
    );

    const emptyAction = hasActiveFilters ? (
        <button
            type="button"
            onClick={handleClearFilters}
            className="inline-flex min-h-[40px] items-center rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-4 py-2 text-sm font-medium text-[var(--gms-text-primary)] transition hover:bg-[var(--gms-bg-surface-hover)]"
        >
            {en.members.list.filters.clearFilters}
        </button>
    ) : canWrite ? (
        <Link
            href="/members/new"
            className="inline-flex min-h-[40px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--gms-brand-primary-hover)]"
        >
            {en.members.list.registerButton}
        </Link>
    ) : undefined;

    return (
        <div className="space-y-6">
            <PageHeader
                title={en.members.list.title}
                subtitle={en.members.list.subtitle}
                breadcrumbs={[
                    { label: en.members.breadcrumbHome, href: "/" },
                    { label: en.members.list.title },
                ]}
                actions={
                    canWrite ? (
                        <Link
                            href="/members/new"
                            className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--gms-brand-primary-hover)]"
                        >
                            {en.members.list.registerButton}
                        </Link>
                    ) : undefined
                }
            />

            <DataTable
                columns={columns}
                rows={data?.items ?? []}
                getRowKey={(row) => row.id}
                isLoading={isLoading}
                errorMessage={errorMessage}
                onRetry={() => {
                    void refetch();
                }}
                emptyTitle={
                    hasActiveFilters
                        ? en.members.list.filteredEmptyTitle
                        : en.members.list.emptyTitle
                }
                emptyDescription={
                    hasActiveFilters
                        ? en.members.list.filteredEmptyDescription
                        : en.members.list.emptyDescription
                }
                emptyAction={emptyAction}
                pagination={data?.pagination}
                onPageChange={setPage}
                onLimitChange={(nextLimit) => {
                    setLimit(nextLimit);
                    setPage(1);
                }}
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSortChange={handleSortChange}
                searchValue={searchInput}
                searchPlaceholder={en.members.list.searchPlaceholder}
                onSearchChange={setSearchInput}
                filters={filters}
                onRowClick={(row) => {
                    router.push(`/members/${row.id}`);
                }}
            />
        </div>
    );
}