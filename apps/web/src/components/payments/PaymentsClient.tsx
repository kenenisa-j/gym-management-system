"use client";

import Link from "next/link";
import { useCallback, useMemo, useState, type FormEvent } from "react";
import {
    ConfirmDialog,
    DataTable,
    PageHeader,
    StatusBadge,
    type DataTableColumn,
    type SortDirection,
} from "@/components/ui";
import { useApiQuery } from "@/hooks/useApiQuery";
import { ApiClientError } from "@/lib/api/errors";
import { proxyFetch } from "@/lib/api/proxy-client";
import { formatEtbString } from "@/lib/members/registration";
import { validateRefundInput } from "@/lib/payments/helpers";
import type {
    PaginatedPaymentsData,
    PaymentMethod,
    PaymentRecord,
    PaymentResponse,
    PaymentSortBy,
    PaymentStatus,
    PaymentType,
    RefundResponse,
} from "@/lib/payments/types";
import { en } from "@/messages/en";
import { RecordPaymentForm } from "./RecordPaymentForm";

export interface PaymentsClientProps {
    mode?: "payments" | "sales";
    canRecord: boolean;
    canVerify: boolean;
    canVoid: boolean;
    canRefund: boolean;
}

const DATETIME_FMT = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Addis_Ababa",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
});

function formatDt(raw: string): string {
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? raw : DATETIME_FMT.format(parsed);
}

export function PaymentsClient({
    mode = "payments",
    canRecord,
    canVerify,
    canVoid,
    canRefund,
}: PaymentsClientProps) {
    const copy = en.payments;
    const isSales = mode === "sales";

    const [tab, setTab] = useState<"all" | "pending">("all");
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(20);
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<PaymentStatus | "">("");
    const [methodFilter, setMethodFilter] = useState<PaymentMethod | "">("");
    const [typeFilter, setTypeFilter] = useState<PaymentType | "">(
        isSales ? "product_sale" : "",
    );
    const [sortBy, setSortBy] = useState<PaymentSortBy>("paidAt");
    const [sortOrder, setSortOrder] = useState<SortDirection>("desc");

    const [recordOpen, setRecordOpen] = useState(false);
    const [selected, setSelected] = useState<PaymentRecord | null>(null);
    const [banner, setBanner] = useState<{
        tone: "positive" | "danger";
        text: string;
    } | null>(null);

    const [busy, setBusy] = useState(false);
    const [voidOpen, setVoidOpen] = useState(false);
    const [refundOpen, setRefundOpen] = useState(false);
    const [refundAmount, setRefundAmount] = useState("");
    const [refundReason, setRefundReason] = useState("");
    const [refundErrors, setRefundErrors] = useState<Record<string, string>>({});

    const effectiveStatus = isSales
        ? statusFilter || undefined
        : tab === "pending"
            ? "pending"
            : statusFilter || undefined;

    const effectiveType = isSales ? "product_sale" : typeFilter || undefined;

    const paymentsQuery = useApiQuery<PaginatedPaymentsData>({
        path: "payments",
        query: {
            page,
            limit,
            search: search.trim() || undefined,
            status: effectiveStatus,
            method: methodFilter || undefined,
            paymentType: effectiveType,
            sortBy,
            sortOrder,
        },
    });

    const handleVerify = useCallback(
        async (payment: PaymentRecord) => {
            if (busy) return;
            setBusy(true);
            setBanner(null);
            try {
                const res = await proxyFetch<PaymentResponse>({
                    path: `payments/${payment.id}/verify`,
                    method: "POST",
                });
                setBanner({ tone: "positive", text: copy.detail.verifySuccess });
                if (selected?.id === payment.id) {
                    setSelected(res.data.payment);
                }
                await paymentsQuery.refetch();
            } catch (caught) {
                setBanner({
                    tone: "danger",
                    text:
                        caught instanceof ApiClientError
                            ? caught.message
                            : en.auth.errors.UNKNOWN_ERROR,
                });
            } finally {
                setBusy(false);
            }
        },
        [busy, copy.detail.verifySuccess, paymentsQuery, selected],
    );

    async function handleVoidConfirm(reason?: string) {
        if (!selected || !reason || busy) return;
        setBusy(true);
        try {
            const res = await proxyFetch<PaymentResponse>({
                path: `payments/${selected.id}/void`,
                method: "POST",
                body: { reason },
            });
            setVoidOpen(false);
            setSelected(res.data.payment);
            setBanner({ tone: "positive", text: copy.detail.voidSuccess });
            await paymentsQuery.refetch();
        } catch (caught) {
            setVoidOpen(false);
            setBanner({
                tone: "danger",
                text:
                    caught instanceof ApiClientError
                        ? caught.message
                        : en.auth.errors.UNKNOWN_ERROR,
            });
        } finally {
            setBusy(false);
        }
    }

    async function handleRefundSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!selected || busy) return;
        const errs = validateRefundInput({
            amount: refundAmount,
            refundableAmount: selected.refundableAmount,
            reason: refundReason,
        });
        if (Object.keys(errs).length > 0) {
            setRefundErrors(errs);
            return;
        }

        setBusy(true);
        setRefundErrors({});
        try {
            await proxyFetch<RefundResponse>({
                path: "refunds",
                method: "POST",
                body: {
                    paymentId: selected.id,
                    amount: refundAmount.trim(),
                    reason: refundReason.trim(),
                },
            });
            const fresh = await proxyFetch<PaymentResponse>({
                path: `payments/${selected.id}`,
                method: "GET",
                idempotency: false,
            });
            setSelected(fresh.data.payment);
            setRefundOpen(false);
            setRefundAmount("");
            setRefundReason("");
            setBanner({ tone: "positive", text: copy.detail.refundSuccess });
            await paymentsQuery.refetch();
        } catch (caught) {
            setBanner({
                tone: "danger",
                text:
                    caught instanceof ApiClientError
                        ? caught.message
                        : en.auth.errors.UNKNOWN_ERROR,
            });
        } finally {
            setBusy(false);
        }
    }

    const columns = useMemo<readonly DataTableColumn<PaymentRecord>[]>(
        () => [
            {
                key: "receiptNo",
                header: copy.columns.receiptNo,
                sortKey: "receiptNo",
                renderCell: (row) => (
                    <span className="font-mono text-xs font-semibold text-[var(--gms-brand-primary)]">
                        #{row.receiptNo}
                    </span>
                ),
            },
            {
                key: "memberName",
                header: copy.columns.member,
                renderCell: (row) => (
                    <div>
                        <p className="font-medium">
                            {row.memberName ?? row.note ?? en.ui.common.emptyValue}
                        </p>
                        {row.membershipCode ? (
                            <p className="font-mono text-xs text-[var(--gms-text-secondary)]">
                                {row.membershipCode}
                            </p>
                        ) : row.referenceNo ? (
                            <p className="font-mono text-xs text-[var(--gms-text-secondary)]">
                                Ref: {row.referenceNo}
                            </p>
                        ) : null}
                    </div>
                ),
            },
            {
                key: "paymentType",
                header: copy.columns.type,
                renderCell: (row) => copy.types[row.paymentType],
            },
            {
                key: "method",
                header: copy.columns.method,
                renderCell: (row) => copy.methods[row.method],
            },
            {
                key: "amount",
                header: copy.columns.amount,
                sortKey: "amount",
                align: "right",
                renderCell: (row) => (
                    <span className="font-semibold tabular-nums">
                        {formatEtbString(row.amount)}
                    </span>
                ),
            },
            {
                key: "status",
                header: copy.columns.status,
                renderCell: (row) => <StatusBadge status={row.status} />,
            },
            {
                key: "paidAt",
                header: copy.columns.paidAt,
                sortKey: "paidAt",
                renderCell: (row) => (
                    <span className="whitespace-nowrap text-xs tabular-nums text-[var(--gms-text-secondary)]">
                        {formatDt(row.paidAt)}
                    </span>
                ),
            },
            {
                key: "actions",
                header: copy.columns.actions,
                align: "right",
                renderCell: (row) => (
                    <div className="flex justify-end gap-1.5">
                        {canVerify && row.status === "pending" ? (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    void handleVerify(row);
                                }}
                                className="rounded-lg bg-[var(--gms-status-positive)] px-2.5 py-1 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                            >
                                {copy.verifyButton}
                            </button>
                        ) : null}
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                setSelected(row);
                                setRefundOpen(false);
                            }}
                            className="rounded-lg border border-[var(--gms-border)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--gms-bg-surface-hover)]"
                        >
                            {copy.viewButton}
                        </button>
                    </div>
                ),
            },
        ],
        [busy, canVerify, copy, handleVerify],
    );

    return (
        <div className="space-y-6">
            <PageHeader
                title={isSales ? copy.salesTitle : copy.title}
                subtitle={isSales ? copy.salesSubtitle : copy.subtitle}
                breadcrumbs={[
                    { label: copy.breadcrumbHome, href: "/" },
                    { label: isSales ? copy.salesTitle : copy.title },
                ]}
                actions={
                    canRecord ? (
                        <button
                            type="button"
                            onClick={() => setRecordOpen((prev) => !prev)}
                            className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--gms-brand-primary-hover)]"
                        >
                            {isSales ? copy.recordSaleButton : copy.recordButton}
                        </button>
                    ) : undefined
                }
            />

            <nav className="flex gap-1 overflow-x-auto border-b border-[var(--gms-border)] pb-px">
                {!isSales ? (
                    <>
                        <button
                            type="button"
                            onClick={() => {
                                setTab("all");
                                setPage(1);
                            }}
                            className={`min-h-[40px] border-b-2 px-4 text-sm font-medium ${tab === "all"
                                    ? "border-[var(--gms-brand-primary)] text-[var(--gms-brand-primary)]"
                                    : "border-transparent text-[var(--gms-text-secondary)]"
                                }`}
                        >
                            {copy.tabs.all}
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setTab("pending");
                                setPage(1);
                            }}
                            className={`min-h-[40px] border-b-2 px-4 text-sm font-medium ${tab === "pending"
                                    ? "border-[var(--gms-brand-primary)] text-[var(--gms-brand-primary)]"
                                    : "border-transparent text-[var(--gms-text-secondary)]"
                                }`}
                        >
                            {copy.tabs.pending}
                        </button>
                        <Link
                            href="/sales"
                            className="inline-flex min-h-[40px] items-center border-b-2 border-transparent px-4 text-sm font-medium text-[var(--gms-text-secondary)] hover:text-[var(--gms-text-primary)]"
                        >
                            {copy.tabs.sales}
                        </Link>
                    </>
                ) : (
                    <Link
                        href="/payments"
                        className="inline-flex min-h-[40px] items-center border-b-2 border-transparent px-4 text-sm font-medium text-[var(--gms-text-secondary)] hover:text-[var(--gms-text-primary)]"
                    >
                        ← {copy.tabs.all}
                    </Link>
                )}
            </nav>

            {banner ? (
                <div
                    role={banner.tone === "danger" ? "alert" : "status"}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-sm ${banner.tone === "positive"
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

            {recordOpen && canRecord ? (
                <RecordPaymentForm
                    canVerify={canVerify}
                    defaultPaymentType={isSales ? "product_sale" : "membership"}
                    lockPaymentType={isSales}
                    onSuccess={(msg) => {
                        setRecordOpen(false);
                        setBanner({ tone: "positive", text: msg });
                        void paymentsQuery.refetch();
                    }}
                    onCancel={() => setRecordOpen(false)}
                />
            ) : null}

            {selected ? (
                <section className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <p className="font-mono text-xs font-semibold text-[var(--gms-brand-primary)]">
                                Receipt #{selected.receiptNo}
                            </p>
                            <h2 className="mt-0.5 text-lg font-semibold">
                                {formatEtbString(selected.amount)} ·{" "}
                                {copy.types[selected.paymentType]}
                            </h2>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge status={selected.status} />
                            <a
                                href={`/api/proxy/payments/${selected.id}/receipt`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-[36px] items-center rounded-xl border border-[var(--gms-border)] px-3 text-xs font-semibold hover:bg-[var(--gms-bg-surface-hover)]"
                            >
                                {copy.detail.receiptPdfButton}
                            </a>
                            <button
                                type="button"
                                onClick={() => setSelected(null)}
                                className="min-h-[36px] rounded-xl border border-[var(--gms-border)] px-3 text-xs font-medium"
                            >
                                {copy.detail.closeButton}
                            </button>
                        </div>
                    </div>

                    <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                        <div>
                            <dt className="text-xs text-[var(--gms-text-secondary)]">
                                {copy.detail.recordedByLabel}
                            </dt>
                            <dd className="font-medium">{selected.recordedBy.fullName}</dd>
                        </div>
                        <div>
                            <dt className="text-xs text-[var(--gms-text-secondary)]">
                                {copy.detail.verifiedByLabel}
                            </dt>
                            <dd className="font-medium">
                                {selected.verifiedBy?.fullName ?? en.ui.common.emptyValue}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-xs text-[var(--gms-text-secondary)]">
                                {copy.detail.refundedLabel}
                            </dt>
                            <dd className="tabular-nums">
                                {formatEtbString(selected.refundedAmount)}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-xs text-[var(--gms-text-secondary)]">
                                {copy.detail.refundableLabel}
                            </dt>
                            <dd className="font-medium tabular-nums">
                                {formatEtbString(selected.refundableAmount)}
                            </dd>
                        </div>
                        {selected.referenceNo ? (
                            <div>
                                <dt className="text-xs text-[var(--gms-text-secondary)]">
                                    {copy.detail.referenceLabel}
                                </dt>
                                <dd className="font-mono text-xs">{selected.referenceNo}</dd>
                            </div>
                        ) : null}
                        {selected.note ? (
                            <div className="sm:col-span-2">
                                <dt className="text-xs text-[var(--gms-text-secondary)]">
                                    {copy.detail.noteLabel}
                                </dt>
                                <dd>{selected.note}</dd>
                            </div>
                        ) : null}
                        {selected.voidReason ? (
                            <div className="sm:col-span-2">
                                <dt className="text-xs text-[var(--gms-status-danger-text)]">
                                    {copy.detail.voidReasonLabel}
                                </dt>
                                <dd className="text-[var(--gms-status-danger-text)]">
                                    {selected.voidReason}
                                </dd>
                            </div>
                        ) : null}
                    </dl>

                    <div className="flex flex-wrap gap-2 border-t border-[var(--gms-border)] pt-4">
                        {canVerify && selected.status === "pending" ? (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                    void handleVerify(selected);
                                }}
                                className="min-h-[40px] rounded-xl bg-[var(--gms-status-positive)] px-4 text-sm font-semibold text-white disabled:opacity-50"
                            >
                                {copy.detail.verifyButton}
                            </button>
                        ) : null}
                        {canRefund &&
                            selected.status === "verified" &&
                            selected.refundableAmount !== "0.00" ? (
                            <button
                                type="button"
                                onClick={() => {
                                    setRefundAmount(selected.refundableAmount);
                                    setRefundReason("");
                                    setRefundErrors({});
                                    setRefundOpen((prev) => !prev);
                                }}
                                className="min-h-[40px] rounded-xl border border-[var(--gms-border)] px-4 text-sm font-medium hover:bg-[var(--gms-bg-surface-hover)]"
                            >
                                {copy.detail.refundButton}
                            </button>
                        ) : null}
                        {canVoid && selected.status !== "voided" ? (
                            <button
                                type="button"
                                disabled={selected.refunds.length > 0}
                                title={
                                    selected.refunds.length > 0
                                        ? copy.detail.voidDisabledRefunds
                                        : undefined
                                }
                                onClick={() => setVoidOpen(true)}
                                className="min-h-[40px] rounded-xl border border-[var(--gms-status-danger)]/40 px-4 text-sm font-medium text-[var(--gms-status-danger-text)] hover:bg-[var(--gms-status-danger-bg)] disabled:cursor-not-allowed disabled:opacity-45"
                            >
                                {copy.detail.voidButton}
                            </button>
                        ) : null}
                    </div>

                    {refundOpen ? (
                        <form
                            onSubmit={(e) => {
                                void handleRefundSubmit(e);
                            }}
                            className="grid grid-cols-1 gap-3 border-t border-[var(--gms-border)] pt-4 sm:grid-cols-3"
                        >
                            <div>
                                <label className="mb-1 block text-xs font-medium">
                                    {copy.detail.refundAmountLabel} (max {selected.refundableAmount})
                                </label>
                                <input
                                    type="text"
                                    inputMode="decimal"
                                    value={refundAmount}
                                    onChange={(e) => setRefundAmount(e.target.value)}
                                    className="block h-10 w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm"
                                />
                                {refundErrors.amount ? (
                                    <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                        {refundErrors.amount}
                                    </p>
                                ) : null}
                            </div>
                            <div>
                                <label className="mb-1 block text-xs font-medium">
                                    {copy.detail.refundReasonLabel} *
                                </label>
                                <input
                                    type="text"
                                    value={refundReason}
                                    onChange={(e) => setRefundReason(e.target.value)}
                                    className="block h-10 w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm"
                                />
                                {refundErrors.reason ? (
                                    <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                        {refundErrors.reason}
                                    </p>
                                ) : null}
                            </div>
                            <div className="flex items-end">
                                <button
                                    type="submit"
                                    disabled={busy}
                                    className="min-h-[40px] rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-50"
                                >
                                    {copy.detail.refundSubmitButton}
                                </button>
                            </div>
                        </form>
                    ) : null}
                </section>
            ) : null}

            <DataTable
                columns={columns}
                rows={paymentsQuery.data?.items ?? []}
                getRowKey={(row) => row.id}
                isLoading={paymentsQuery.isLoading}
                errorMessage={paymentsQuery.errorMessage}
                onRetry={() => {
                    void paymentsQuery.refetch();
                }}
                emptyTitle={
                    tab === "pending" && !isSales
                        ? copy.emptyPendingTitle
                        : copy.emptyTitle
                }
                emptyDescription={
                    tab === "pending" && !isSales
                        ? copy.emptyPendingDescription
                        : copy.emptyDescription
                }
                pagination={paymentsQuery.data?.pagination}
                onPageChange={setPage}
                onLimitChange={(next) => {
                    setLimit(next);
                    setPage(1);
                }}
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSortChange={(key, order) => {
                    setSortBy(key as PaymentSortBy);
                    setSortOrder(order);
                    setPage(1);
                }}
                searchValue={search}
                searchPlaceholder={copy.searchPlaceholder}
                onSearchChange={(val) => {
                    setSearch(val);
                    setPage(1);
                }}
                onRowClick={(row) => {
                    setSelected(row);
                    setRefundOpen(false);
                }}
                filters={
                    <>
                        {tab !== "pending" || isSales ? (
                            <select
                                value={statusFilter}
                                onChange={(e) => {
                                    setStatusFilter(e.target.value as PaymentStatus | "");
                                    setPage(1);
                                }}
                                className="h-10 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm"
                            >
                                <option value="">{copy.filters.allStatuses}</option>
                                <option value="pending">{en.ui.statuses.pending}</option>
                                <option value="verified">{en.ui.statuses.verified}</option>
                                <option value="voided">{en.ui.statuses.voided}</option>
                            </select>
                        ) : null}
                        <select
                            value={methodFilter}
                            onChange={(e) => {
                                setMethodFilter(e.target.value as PaymentMethod | "");
                                setPage(1);
                            }}
                            className="h-10 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm"
                        >
                            <option value="">{copy.filters.allMethods}</option>
                            <option value="cash">{copy.methods.cash}</option>
                            <option value="bank_transfer">
                                {copy.methods.bank_transfer}
                            </option>
                            <option value="telebirr">{copy.methods.telebirr}</option>
                        </select>
                        {!isSales ? (
                            <select
                                value={typeFilter}
                                onChange={(e) => {
                                    setTypeFilter(e.target.value as PaymentType | "");
                                    setPage(1);
                                }}
                                className="h-10 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm"
                            >
                                <option value="">{copy.filters.allTypes}</option>
                                <option value="membership">{copy.types.membership}</option>
                                <option value="personal_training">
                                    {copy.types.personal_training}
                                </option>
                                <option value="product_sale">{copy.types.product_sale}</option>
                                <option value="other">{copy.types.other}</option>
                            </select>
                        ) : null}
                    </>
                }
            />

            <ConfirmDialog
                open={voidOpen}
                title={copy.detail.voidTitle}
                description={copy.detail.voidDescription}
                variant="destructive"
                requireReason
                reasonLabel={copy.detail.voidReasonInputLabel}
                isLoading={busy}
                onConfirm={(reason) => handleVoidConfirm(reason)}
                onCancel={() => setVoidOpen(false)}
            />
        </div>
    );
}