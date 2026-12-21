"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
    ConfirmDialog,
    DataTable,
    EmptyState,
    ErrorState,
    PageHeader,
    StatusBadge,
    type DataTableColumn,
} from "@/components/ui";
import { useApiQuery } from "@/hooks/useApiQuery";
import { ApiClientError } from "@/lib/api/errors";
import { proxyFetch } from "@/lib/api/proxy-client";
import {
    formatStayDuration,
    mapCheckinResultMessage,
    validateManualCheckIn,
    WEEKDAY_SHORT_LABELS,
} from "@/lib/attendance/helpers";
import type {
    AttendanceRecord,
    CheckInMethod,
    CheckInResult,
    GymBusyResponse,
    PaginatedAttemptsData,
    PaginatedAttendanceData,
    TodayAttendanceResponse,
} from "@/lib/attendance/types";
import type { PaginatedMembersData } from "@/lib/members/types";
import { en } from "@/messages/en";

export interface AttendanceClientProps {
    canManual: boolean;
    canOverride: boolean;
    canManageQr: boolean;
}

type AttendanceTab = "today" | "history" | "attempts" | "busy";

const RESULT_OPTIONS: readonly CheckInResult[] = [
    "success",
    "expired",
    "frozen",
    "suspended",
    "inactive",
    "already_checked_in",
    "already_checked_out",
    "invalid_qr",
];

const TIME_FMT = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Addis_Ababa",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
});

const DATETIME_FMT = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Addis_Ababa",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
});

function formatTime(raw?: string | null): string {
    if (!raw) return en.ui.common.emptyValue;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? en.ui.common.emptyValue : TIME_FMT.format(d);
}

function formatDateTime(raw?: string | null): string {
    if (!raw) return en.ui.common.emptyValue;
    const d = new Date(raw);
    return Number.isNaN(d.getTime())
        ? en.ui.common.emptyValue
        : DATETIME_FMT.format(d);
}

function getRowMemberName(row: AttendanceRecord): string {
    return (
        row.member?.fullName ??
        row.memberFullName ??
        row.memberName ??
        `Member #${row.memberId ?? row.member_id ?? row.id}`
    );
}

function getRowMemberId(row: AttendanceRecord): string | null {
    return row.member?.id ?? row.memberId ?? row.member_id ?? null;
}

function getRowCode(row: AttendanceRecord): string | null {
    return row.member?.membershipCode ?? row.membershipCode ?? null;
}

function getRowIn(row: AttendanceRecord): string | null {
    return row.checkedInAt ?? row.checked_in_at ?? null;
}

function getRowOut(row: AttendanceRecord): string | null {
    return row.checkedOutAt ?? row.checked_out_at ?? null;
}

function getRowAutoClosed(row: AttendanceRecord): boolean {
    return Boolean(row.autoClosed ?? row.auto_closed);
}

function getRowMethod(row: AttendanceRecord): string {
    return row.method ?? row.checkInMethod ?? row.check_in_method ?? "manual";
}

function getRowDate(row: AttendanceRecord): string {
    const raw = row.localDate ?? row.local_date;
    return raw ? raw.slice(0, 10) : en.ui.common.emptyValue;
}

export function AttendanceClient({
    canManual,
    canOverride,
    canManageQr,
}: AttendanceClientProps) {
    const copy = en.attendance;
    const [tab, setTab] = useState<AttendanceTab>("today");
    const [banner, setBanner] = useState<{
        tone: "positive" | "danger";
        text: string;
    } | null>(null);
    const [busyAction, setBusyAction] = useState(false);

    // Manual check-in state
    const [memberSearch, setMemberSearch] = useState("");
    const [debouncedMemberSearch, setDebouncedMemberSearch] = useState("");
    const [selectedMemberId, setSelectedMemberId] = useState("");
    const [overrideOpen, setOverrideOpen] = useState(false);

    // History filters
    const [histPage, setHistPage] = useState(1);
    const [histFrom, setHistFrom] = useState("");
    const [histTo, setHistTo] = useState("");
    const [histMethod, setHistMethod] = useState<CheckInMethod | "">("");
    const [histOpenOnly, setHistOpenOnly] = useState(false);

    // Attempts filters
    const [attPage, setAttPage] = useState(1);
    const [attResult, setAttResult] = useState<CheckInResult | "">("");
    const [attFrom, setAttFrom] = useState("");
    const [attTo, setAttTo] = useState("");

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setDebouncedMemberSearch(memberSearch.trim());
        }, 250);
        return () => window.clearTimeout(timer);
    }, [memberSearch]);

    const todayQuery = useApiQuery<TodayAttendanceResponse>({
        path: "attendance/today",
        enabled: tab === "today",
    });

    const busyQuery = useApiQuery<GymBusyResponse>({
        path: "attendance/busy",
        enabled: tab === "today" || tab === "busy",
    });

    const historyQuery = useApiQuery<PaginatedAttendanceData>({
        path: "attendance",
        query: {
            page: histPage,
            limit: 20,
            fromDate: histFrom || undefined,
            toDate: histTo || undefined,
            method: histMethod || undefined,
            openOnly: histOpenOnly ? "true" : undefined,
            sortOrder: "desc",
        },
        enabled: tab === "history",
    });

    const attemptsQuery = useApiQuery<PaginatedAttemptsData>({
        path: "attendance/attempts",
        query: {
            page: attPage,
            limit: 20,
            result: attResult || undefined,
            from: attFrom || undefined,
            to: attTo || undefined,
        },
        enabled: tab === "attempts",
    });

    const memberSearchQuery = useApiQuery<PaginatedMembersData>({
        path: "members",
        query: {
            limit: 15,
            search: debouncedMemberSearch || undefined,
            sortBy: "fullName",
            sortOrder: "asc",
        },
        enabled: canManual && tab === "today",
    });

    // Auto-refresh today view every 30s
    useEffect(() => {
        if (tab !== "today") return;
        const interval = window.setInterval(() => {
            void todayQuery.refetch();
            void busyQuery.refetch();
        }, 30000);
        return () => window.clearInterval(interval);
    }, [tab, todayQuery, busyQuery]);

    async function handleManualCheckIn(override = false, reason?: string) {
        if (busyAction) return;
        const errs = validateManualCheckIn({
            memberId: selectedMemberId,
            override,
            overrideReason: reason,
        });
        if (Object.keys(errs).length > 0) {
            setBanner({
                tone: "danger",
                text: errs.memberId ?? errs.overrideReason ?? en.auth.errors.VALIDATION_ERROR,
            });
            return;
        }

        setBusyAction(true);
        setBanner(null);
        try {
            await proxyFetch({
                path: "attendance/manual-checkin",
                method: "POST",
                body: {
                    memberId: selectedMemberId,
                    ...(override ? { override: true, overrideReason: reason } : {}),
                },
            });
            setOverrideOpen(false);
            setBanner({ tone: "positive", text: copy.manualCheckIn.successMessage });
            await todayQuery.refetch();
            await busyQuery.refetch();
        } catch (caught) {
            setOverrideOpen(false);
            setBanner({
                tone: "danger",
                text:
                    caught instanceof ApiClientError
                        ? caught.message
                        : en.auth.errors.UNKNOWN_ERROR,
            });
        } finally {
            setBusyAction(false);
        }
    }

    async function handleCheckOut(memberId: string) {
        if (busyAction) return;
        setBusyAction(true);
        setBanner(null);
        try {
            await proxyFetch({
                path: "attendance/manual-checkout",
                method: "POST",
                body: { memberId },
            });
            setBanner({ tone: "positive", text: copy.checkOutSuccess });
            await todayQuery.refetch();
            await busyQuery.refetch();
        } catch (caught) {
            setBanner({
                tone: "danger",
                text:
                    caught instanceof ApiClientError
                        ? caught.message
                        : en.auth.errors.UNKNOWN_ERROR,
            });
        } finally {
            setBusyAction(false);
        }
    }

    const historyColumns = useMemo<readonly DataTableColumn<AttendanceRecord>[]>(
        () => [
            {
                key: "member",
                header: copy.columns.member,
                renderCell: (row) => (
                    <div>
                        <p className="font-medium">{getRowMemberName(row)}</p>
                        {getRowCode(row) ? (
                            <p className="font-mono text-xs text-[var(--gms-brand-primary)]">
                                {getRowCode(row)}
                            </p>
                        ) : null}
                    </div>
                ),
            },
            {
                key: "localDate",
                header: copy.columns.date,
                renderCell: (row) => (
                    <span className="tabular-nums">{getRowDate(row)}</span>
                ),
            },
            {
                key: "checkedInAt",
                header: copy.columns.checkedIn,
                renderCell: (row) => (
                    <span className="tabular-nums">{formatTime(getRowIn(row))}</span>
                ),
            },
            {
                key: "checkedOutAt",
                header: copy.columns.checkedOut,
                renderCell: (row) => {
                    if (getRowAutoClosed(row)) {
                        return (
                            <StatusBadge
                                status="pending"
                                label={copy.autoClosedBadge}
                                tone="warning"
                            />
                        );
                    }
                    const out = getRowOut(row);
                    return out ? (
                        <span className="tabular-nums">{formatTime(out)}</span>
                    ) : (
                        <StatusBadge status="active" label={copy.stillInsideBadge} />
                    );
                },
            },
            {
                key: "stay",
                header: copy.columns.stay,
                renderCell: (row) => (
                    <span className="tabular-nums">
                        {formatStayDuration({
                            checkedInAt: getRowIn(row),
                            checkedOutAt: getRowOut(row),
                            autoClosed: getRowAutoClosed(row),
                        })}
                    </span>
                ),
            },
            {
                key: "method",
                header: copy.columns.method,
                renderCell: (row) => (
                    <span className="uppercase text-xs text-[var(--gms-text-secondary)]">
                        {getRowMethod(row)}
                    </span>
                ),
            },
        ],
        [copy],
    );

    const attemptColumns = useMemo<
        readonly DataTableColumn<PaginatedAttemptsData["items"][number]>[]
    >(
        () => [
            {
                key: "attempted_at",
                header: copy.columns.attemptedAt,
                renderCell: (row) => (
                    <span className="whitespace-nowrap text-xs tabular-nums">
                        {formatDateTime(row.attempted_at ?? row.created_at)}
                    </span>
                ),
            },
            {
                key: "member",
                header: copy.columns.member,
                renderCell: (row) =>
                    row.member?.full_name ??
                    row.member_name ??
                    (row.member_id ? `Member #${row.member_id}` : en.ui.common.emptyValue),
            },
            {
                key: "result",
                header: copy.columns.result,
                renderCell: (row) => (
                    <StatusBadge
                        status={row.result === "success" ? "allowed" : "rejected"}
                        label={row.result.replaceAll("_", " ")}
                        tone={row.result === "success" ? "positive" : "danger"}
                    />
                ),
            },
            {
                key: "reason",
                header: copy.columns.reason,
                renderCell: (row) => (
                    <span className="text-xs text-[var(--gms-text-secondary)]">
                        {row.override_reason ?? row.reason ?? mapCheckinResultMessage(row.result)}
                    </span>
                ),
            },
        ],
        [copy],
    );

    const todayList = todayQuery.data?.checkins ?? [];
    const busyNow = busyQuery.data?.busy.now;
    const byHour = busyQuery.data?.busy.byHour ?? [];
    const maxAvg = useMemo(
        () => Math.max(1, ...byHour.map((b) => b.avgCheckins)),
        [byHour],
    );

    const inputClass =
        "block h-10 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm focus:border-[var(--gms-brand-primary)] focus:outline-none";

    return (
        <div className="space-y-6">
            <PageHeader
                title={copy.title}
                subtitle={copy.subtitle}
                breadcrumbs={[
                    { label: copy.breadcrumbHome, href: "/" },
                    { label: copy.title },
                ]}
                actions={
                    <>
                        {canManageQr ? (
                            <Link
                                href="/qr"
                                className="inline-flex min-h-[40px] items-center rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-4 text-sm font-medium hover:bg-[var(--gms-bg-surface-hover)]"
                            >
                                {copy.qrLinkButton}
                            </Link>
                        ) : null}
                        <button
                            type="button"
                            onClick={() => {
                                void todayQuery.refetch();
                                void busyQuery.refetch();
                            }}
                            className="inline-flex min-h-[40px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--gms-brand-primary-hover)]"
                        >
                            {copy.refreshButton}
                        </button>
                    </>
                }
            />

            <nav className="flex gap-1 overflow-x-auto border-b border-[var(--gms-border)] pb-px">
                {(
                    [
                        { id: "today", label: copy.tabs.today },
                        { id: "history", label: copy.tabs.history },
                        { id: "attempts", label: copy.tabs.attempts },
                        { id: "busy", label: copy.tabs.busyHours },
                    ] as const
                ).map((item) => (
                    <button
                        key={item.id}
                        type="button"
                        onClick={() => setTab(item.id)}
                        className={`min-h-[40px] shrink-0 border-b-2 px-4 text-sm font-medium ${tab === item.id
                                ? "border-[var(--gms-brand-primary)] text-[var(--gms-brand-primary)]"
                                : "border-transparent text-[var(--gms-text-secondary)]"
                            }`}
                    >
                        {item.label}
                    </button>
                ))}
            </nav>

            {banner ? (
                <div
                    role={banner.tone === "danger" ? "alert" : "status"}
                    className={`flex items-center justify-between rounded-xl border p-3.5 text-sm ${banner.tone === "positive"
                            ? "border-[var(--gms-status-positive)]/30 bg-[var(--gms-status-positive-bg)] text-[var(--gms-status-positive-text)]"
                            : "border-[var(--gms-status-danger)]/30 bg-[var(--gms-status-danger-bg)] text-[var(--gms-status-danger-text)]"
                        }`}
                >
                    <span>{banner.text}</span>
                    <button
                        type="button"
                        onClick={() => setBanner(null)}
                        className="text-xs font-semibold underline"
                    >
                        {en.ui.common.clear}
                    </button>
                </div>
            ) : null}

            {tab === "today" ? (
                <div className="space-y-6">
                    <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4">
                            <p className="text-xs text-[var(--gms-text-secondary)]">
                                {copy.insideNowLabel}
                            </p>
                            <p className="mt-1 text-2xl font-semibold tabular-nums">
                                {busyNow?.insideNow ?? 0}
                            </p>
                        </div>
                        <div className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4">
                            <p className="text-xs text-[var(--gms-text-secondary)]">
                                {copy.todayCountLabel}
                            </p>
                            <p className="mt-1 text-2xl font-semibold tabular-nums">
                                {todayList.length}
                            </p>
                        </div>
                        <div className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4">
                            <p className="text-xs text-[var(--gms-text-secondary)]">
                                {copy.capacityLabel}
                            </p>
                            <p className="mt-1 text-2xl font-semibold tabular-nums">
                                {busyNow ? `${busyNow.pctFull}%` : en.ui.common.emptyValue}
                            </p>
                        </div>
                        <div className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4">
                            <p className="text-xs text-[var(--gms-text-secondary)]">
                                {copy.busyLevelLabel}
                            </p>
                            <div className="mt-1.5">
                                {busyNow ? (
                                    <StatusBadge
                                        status={busyNow.level}
                                        tone={
                                            busyNow.level === "busy"
                                                ? "danger"
                                                : busyNow.level === "moderate"
                                                    ? "warning"
                                                    : "positive"
                                        }
                                    />
                                ) : (
                                    en.ui.common.emptyValue
                                )}
                            </div>
                        </div>
                    </section>

                    {canManual ? (
                        <section className="space-y-3 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5">
                            <h2 className="text-base font-semibold">
                                {copy.manualCheckIn.heading}
                            </h2>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <input
                                    type="search"
                                    value={memberSearch}
                                    onChange={(e) => setMemberSearch(e.target.value)}
                                    placeholder={copy.manualCheckIn.searchPlaceholder}
                                    className={inputClass}
                                />
                                <select
                                    value={selectedMemberId}
                                    onChange={(e) => setSelectedMemberId(e.target.value)}
                                    className={inputClass}
                                >
                                    <option value="">{copy.manualCheckIn.selectMember}</option>
                                    {(memberSearchQuery.data?.items ?? []).map((m) => (
                                        <option key={m.id} value={m.id}>
                                            {m.fullName} ({m.membershipCode})
                                        </option>
                                    ))}
                                </select>
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        disabled={busyAction || !selectedMemberId}
                                        onClick={() => {
                                            void handleManualCheckIn(false);
                                        }}
                                        className="min-h-[40px] flex-1 rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-50"
                                    >
                                        {copy.manualCheckIn.checkInButton}
                                    </button>
                                    {canOverride ? (
                                        <button
                                            type="button"
                                            disabled={busyAction || !selectedMemberId}
                                            onClick={() => setOverrideOpen(true)}
                                            className="min-h-[40px] rounded-xl border border-[var(--gms-status-warning)]/40 px-3 text-sm font-medium text-[var(--gms-status-warning-text)] disabled:opacity-50"
                                        >
                                            {copy.manualCheckIn.overrideButton}
                                        </button>
                                    ) : null}
                                </div>
                            </div>
                        </section>
                    ) : null}

                    <section className="overflow-hidden rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)]">
                        <div className="flex items-center justify-between border-b border-[var(--gms-border)] px-5 py-3">
                            <h2 className="text-sm font-semibold">{copy.tabs.today}</h2>
                            <span className="text-xs text-[var(--gms-text-muted)]">
                                {copy.refreshLabel}
                            </span>
                        </div>
                        {todayQuery.isLoading ? (
                            <div className="p-6">
                                <div className="h-24 animate-pulse rounded-xl bg-[var(--gms-bg-surface-hover)]" />
                            </div>
                        ) : todayQuery.errorMessage ? (
                            <div className="p-6">
                                <ErrorState
                                    message={todayQuery.errorMessage}
                                    onRetry={() => {
                                        void todayQuery.refetch();
                                    }}
                                    compact
                                />
                            </div>
                        ) : todayList.length === 0 ? (
                            <div className="p-6">
                                <EmptyState
                                    title={copy.emptyTodayTitle}
                                    description={copy.emptyTodayDescription}
                                    compact
                                />
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="min-w-full divide-y divide-[var(--gms-border)] text-sm">
                                    <thead className="bg-[var(--gms-bg-surface-muted)]">
                                        <tr>
                                            <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                                {copy.columns.member}
                                            </th>
                                            <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                                {copy.columns.checkedIn}
                                            </th>
                                            <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                                {copy.columns.checkedOut}
                                            </th>
                                            <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                                {copy.columns.stay}
                                            </th>
                                            <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                                {copy.columns.actions}
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--gms-border)]">
                                        {todayList.map((row) => {
                                            const mid = getRowMemberId(row);
                                            const isOpen = !getRowOut(row) && !getRowAutoClosed(row);
                                            return (
                                                <tr key={row.id}>
                                                    <td className="px-4 py-3">
                                                        <p className="font-medium">{getRowMemberName(row)}</p>
                                                        {getRowCode(row) ? (
                                                            <p className="font-mono text-xs text-[var(--gms-brand-primary)]">
                                                                {getRowCode(row)}
                                                            </p>
                                                        ) : null}
                                                    </td>
                                                    <td className="px-4 py-3 tabular-nums">
                                                        {formatTime(getRowIn(row))}
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        {getRowAutoClosed(row) ? (
                                                            <StatusBadge
                                                                status="pending"
                                                                label={copy.autoClosedBadge}
                                                                tone="warning"
                                                            />
                                                        ) : getRowOut(row) ? (
                                                            <span className="tabular-nums">
                                                                {formatTime(getRowOut(row))}
                                                            </span>
                                                        ) : (
                                                            <StatusBadge
                                                                status="active"
                                                                label={copy.stillInsideBadge}
                                                            />
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 tabular-nums">
                                                        {formatStayDuration({
                                                            checkedInAt: getRowIn(row),
                                                            checkedOutAt: getRowOut(row),
                                                            autoClosed: getRowAutoClosed(row),
                                                        })}
                                                    </td>
                                                    <td className="px-4 py-3 text-right">
                                                        {canManual && isOpen && mid ? (
                                                            <button
                                                                type="button"
                                                                disabled={busyAction}
                                                                onClick={() => {
                                                                    void handleCheckOut(mid);
                                                                }}
                                                                className="rounded-lg border border-[var(--gms-border)] px-3 py-1 text-xs font-medium hover:bg-[var(--gms-bg-surface-hover)] disabled:opacity-50"
                                                            >
                                                                {copy.checkOutButton}
                                                            </button>
                                                        ) : null}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>
                </div>
            ) : null}

            {tab === "history" ? (
                <DataTable
                    columns={historyColumns}
                    rows={historyQuery.data?.items ?? []}
                    getRowKey={(row) => row.id}
                    isLoading={historyQuery.isLoading}
                    errorMessage={historyQuery.errorMessage}
                    onRetry={() => {
                        void historyQuery.refetch();
                    }}
                    emptyTitle={copy.emptyHistoryTitle}
                    emptyDescription={copy.emptyHistoryDescription}
                    pagination={historyQuery.data?.pagination}
                    onPageChange={setHistPage}
                    filters={
                        <>
                            <input
                                type="date"
                                value={histFrom}
                                onChange={(e) => {
                                    setHistFrom(e.target.value);
                                    setHistPage(1);
                                }}
                                className={inputClass}
                            />
                            <input
                                type="date"
                                value={histTo}
                                onChange={(e) => {
                                    setHistTo(e.target.value);
                                    setHistPage(1);
                                }}
                                className={inputClass}
                            />
                            <select
                                value={histMethod}
                                onChange={(e) => {
                                    setHistMethod(e.target.value as CheckInMethod | "");
                                    setHistPage(1);
                                }}
                                className={inputClass}
                            >
                                <option value="">{copy.filters.allMethods}</option>
                                <option value="qr">QR</option>
                                <option value="manual">Manual</option>
                            </select>
                            <label className="inline-flex items-center gap-1.5 text-xs font-medium">
                                <input
                                    type="checkbox"
                                    checked={histOpenOnly}
                                    onChange={(e) => {
                                        setHistOpenOnly(e.target.checked);
                                        setHistPage(1);
                                    }}
                                />
                                <span>{copy.filters.openOnly}</span>
                            </label>
                        </>
                    }
                />
            ) : null}

            {tab === "attempts" ? (
                <DataTable
                    columns={attemptColumns}
                    rows={attemptsQuery.data?.items ?? []}
                    getRowKey={(row) => row.id}
                    isLoading={attemptsQuery.isLoading}
                    errorMessage={attemptsQuery.errorMessage}
                    onRetry={() => {
                        void attemptsQuery.refetch();
                    }}
                    emptyTitle={copy.emptyAttemptsTitle}
                    emptyDescription={copy.emptyAttemptsDescription}
                    pagination={attemptsQuery.data?.pagination}
                    onPageChange={setAttPage}
                    filters={
                        <>
                            <select
                                value={attResult}
                                onChange={(e) => {
                                    setAttResult(e.target.value as CheckInResult | "");
                                    setAttPage(1);
                                }}
                                className={inputClass}
                            >
                                <option value="">{copy.filters.allResults}</option>
                                {RESULT_OPTIONS.map((res) => (
                                    <option key={res} value={res}>
                                        {res.replaceAll("_", " ")}
                                    </option>
                                ))}
                            </select>
                            <input
                                type="date"
                                value={attFrom}
                                onChange={(e) => {
                                    setAttFrom(e.target.value);
                                    setAttPage(1);
                                }}
                                className={inputClass}
                            />
                            <input
                                type="date"
                                value={attTo}
                                onChange={(e) => {
                                    setAttTo(e.target.value);
                                    setAttPage(1);
                                }}
                                className={inputClass}
                            />
                        </>
                    }
                />
            ) : null}

            {tab === "busy" ? (
                <section className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5">
                    {busyQuery.isLoading ? (
                        <div className="h-40 animate-pulse rounded-xl bg-[var(--gms-bg-surface-hover)]" />
                    ) : busyQuery.errorMessage ? (
                        <ErrorState
                            message={busyQuery.errorMessage}
                            onRetry={() => {
                                void busyQuery.refetch();
                            }}
                            compact
                        />
                    ) : byHour.length === 0 ? (
                        <EmptyState
                            title={copy.emptyBusyTitle}
                            description={copy.emptyBusyDescription}
                            compact
                        />
                    ) : (
                        <div className="space-y-2.5">
                            {byHour.map((entry) => {
                                const widthPct = Math.max(
                                    4,
                                    Math.round((entry.avgCheckins / maxAvg) * 100),
                                );
                                return (
                                    <div
                                        key={`${entry.weekday}-${entry.hour}`}
                                        className="grid grid-cols-[90px_1fr_56px] items-center gap-3 text-xs"
                                    >
                                        <span className="font-medium tabular-nums text-[var(--gms-text-secondary)]">
                                            {WEEKDAY_SHORT_LABELS[entry.weekday] ?? `D${entry.weekday}`}{" "}
                                            {String(entry.hour).padStart(2, "0")}:00
                                        </span>
                                        <div className="h-3 overflow-hidden rounded-full bg-[var(--gms-bg-surface-muted)]">
                                            <div
                                                style={{ width: `${widthPct}%` }}
                                                className="h-full rounded-full bg-[var(--gms-brand-primary)]"
                                            />
                                        </div>
                                        <span className="text-right font-semibold tabular-nums">
                                            {entry.avgCheckins}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>
            ) : null}

            <ConfirmDialog
                open={overrideOpen}
                title={copy.manualCheckIn.overrideTitle}
                description={copy.manualCheckIn.overrideDescription}
                variant="destructive"
                requireReason
                reasonLabel={copy.manualCheckIn.overrideReasonLabel}
                isLoading={busyAction}
                onConfirm={(reason) => handleManualCheckIn(true, reason)}
                onCancel={() => setOverrideOpen(false)}
            />
        </div>
    );
}