"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
    ConfirmDialog,
    DataTable,
    EmptyState,
    FileUpload,
    MoneyText,
    PageHeader,
    StatusBadge,
    type DataTableColumn,
    type DataTablePagination,
} from "@/components/ui";
import { ApiClientError } from "@/lib/api/errors";
import { proxyFetch } from "@/lib/api/proxy-client";
import {
    fetchPaginatedViaProxy,
    getAddisTodayIso,
    normalizeMoneyString,
    validateExpenseForm,
    type ExpenseFormErrors,
} from "@/lib/finance/helpers";
import {
    EXPENSE_CATEGORIES,
    type CreateExpensePayload,
    type ExpenseCategory,
    type ExpenseItem,
    type UpdateExpensePayload,
} from "@/lib/finance/types";
import { en } from "@/messages/en";
import { FinanceSubNav } from "./FinanceSubNav";

export interface ExpensesClientProps {
    canViewFinance: boolean;
    canManageExpenses: boolean;
}

export function ExpensesClient({
    canViewFinance,
    canManageExpenses,
}: ExpensesClientProps) {
    const copy = en.finance.expenses;

    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(20);
    const [categoryFilter, setCategoryFilter] = useState<string>("");
    const [fromFilter, setFromFilter] = useState<string>("");
    const [toFilter, setToFilter] = useState<string>("");

    const [rows, setRows] = useState<ExpenseItem[]>([]);
    const [pagination, setPagination] = useState<DataTablePagination>({
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 1,
    });
    const [isLoading, setIsLoading] = useState(canManageExpenses);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [refreshTick, setRefreshTick] = useState(0);

    const [banner, setBanner] = useState<{
        tone: "positive" | "danger";
        text: string;
    } | null>(null);

    const [formOpen, setFormOpen] = useState(false);
    const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);
    const [category, setCategory] = useState<ExpenseCategory>("rent");
    const [amount, setAmount] = useState("");
    const [spentOn, setSpentOn] = useState(() => getAddisTodayIso());
    const [description, setDescription] = useState("");
    const [receiptFileId, setReceiptFileId] = useState<number | null>(null);
    const [formErrors, setFormErrors] = useState<ExpenseFormErrors>({});
    const [submitting, setSubmitting] = useState(false);
    const [uploadResetKey, setUploadResetKey] = useState(0);

    const [voidTarget, setVoidTarget] = useState<ExpenseItem | null>(null);
    const [voiding, setVoiding] = useState(false);

    const hasFilters = Boolean(categoryFilter || fromFilter || toFilter);

    const triggerReload = useCallback(() => {
        setRefreshTick((t) => t + 1);
    }, []);

    useEffect(() => {
        if (!canManageExpenses) return;

        const controller = new AbortController();
        let active = true;

        async function load() {
            setIsLoading(true);
            setErrorMessage(null);
            try {
                const result = await fetchPaginatedViaProxy<ExpenseItem>(
                    "expenses",
                    {
                        page,
                        limit,
                        category: categoryFilter || undefined,
                        from: fromFilter || undefined,
                        to: toFilter || undefined,
                    },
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
    }, [canManageExpenses, page, limit, categoryFilter, fromFilter, toFilter, refreshTick]);

    const openCreateForm = useCallback(() => {
        setEditingExpense(null);
        setCategory("rent");
        setAmount("");
        setSpentOn(getAddisTodayIso());
        setDescription("");
        setReceiptFileId(null);
        setFormErrors({});
        setUploadResetKey((k) => k + 1);
        setFormOpen(true);
    }, []);

    const openEditForm = useCallback((expense: ExpenseItem) => {
        setEditingExpense(expense);
        setCategory(expense.category);
        setAmount(expense.amount);
        setSpentOn(expense.spent_on);
        setDescription(expense.description ?? "");
        const existingId = expense.receipt_file_id
            ? Number(expense.receipt_file_id)
            : null;
        setReceiptFileId(
            existingId && Number.isInteger(existingId) && existingId > 0
                ? existingId
                : null,
        );
        setFormErrors({});
        setUploadResetKey((k) => k + 1);
        setFormOpen(true);
    }, []);

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        if (submitting) return;

        const errors = validateExpenseForm(
            { category, amount, spent_on: spentOn, description },
            copy.validation,
        );
        if (Object.keys(errors).length > 0) {
            setFormErrors(errors);
            return;
        }

        setFormErrors({});
        setSubmitting(true);

        try {
            const normalizedAmount = normalizeMoneyString(amount);
            const trimmedDescription = description.trim();

            if (editingExpense) {
                const payload: UpdateExpensePayload = {
                    category,
                    amount: normalizedAmount,
                    spent_on: spentOn.trim() || undefined,
                    description: trimmedDescription.length > 0 ? trimmedDescription : null,
                    receipt_file_id: receiptFileId,
                };
                await proxyFetch<ExpenseItem>({
                    path: `expenses/${editingExpense.id}`,
                    method: "PATCH",
                    body: payload,
                });
                setBanner({ tone: "positive", text: copy.form.updatedSuccess });
            } else {
                const payload: CreateExpensePayload = {
                    category,
                    amount: normalizedAmount,
                    spent_on: spentOn.trim() || undefined,
                    description:
                        trimmedDescription.length > 0 ? trimmedDescription : undefined,
                    receipt_file_id: receiptFileId ?? undefined,
                };
                await proxyFetch<ExpenseItem>({
                    path: "expenses",
                    method: "POST",
                    body: payload,
                });
                setBanner({ tone: "positive", text: copy.form.createdSuccess });
            }

            setFormOpen(false);
            setEditingExpense(null);
            triggerReload();
        } catch (caught) {
            setBanner({
                tone: "danger",
                text:
                    caught instanceof ApiClientError
                        ? caught.message
                        : en.auth.errors.UNKNOWN_ERROR,
            });
        } finally {
            setSubmitting(false);
        }
    }

    async function handleVoidConfirm(reason?: string) {
        if (!voidTarget || !reason || voiding) return;
        setVoiding(true);
        try {
            await proxyFetch<ExpenseItem>({
                path: `expenses/${voidTarget.id}/void`,
                method: "POST",
                body: { reason: reason.trim() },
            });
            setVoidTarget(null);
            setBanner({ tone: "positive", text: copy.voidDialog.success });
            triggerReload();
        } catch (caught) {
            setVoidTarget(null);
            setBanner({
                tone: "danger",
                text:
                    caught instanceof ApiClientError
                        ? caught.message
                        : en.auth.errors.UNKNOWN_ERROR,
            });
        } finally {
            setVoiding(false);
        }
    }

    const columns = useMemo<readonly DataTableColumn<ExpenseItem>[]>(
        () => [
            {
                key: "spent_on",
                header: copy.columns.date,
                renderCell: (row) => <span className="tabular-nums">{row.spent_on}</span>,
            },
            {
                key: "category",
                header: copy.columns.category,
                renderCell: (row) => (
                    <span className="font-medium">
                        {en.finance.categories[row.category]}
                    </span>
                ),
            },
            {
                key: "description",
                header: copy.columns.description,
                renderCell: (row) => (
                    <div className="max-w-[260px]">
                        <p className="truncate text-sm">
                            {row.description ?? en.ui.common.emptyValue}
                        </p>
                        {row.void_reason ? (
                            <p className="truncate text-xs text-[var(--gms-status-danger-text)]">
                                {row.void_reason}
                            </p>
                        ) : null}
                    </div>
                ),
            },
            {
                key: "amount",
                header: copy.columns.amount,
                align: "right",
                renderCell: (row) => (
                    <MoneyText
                        amount={row.amount}
                        className={
                            row.voided_at ? "line-through text-[var(--gms-text-secondary)]" : "font-semibold"
                        }
                    />
                ),
            },
            {
                key: "receipt",
                header: copy.columns.receipt,
                renderCell: (row) =>
                    row.receipt_file_id ? (
                        <a
                            href={`/api/proxy/files/${encodeURIComponent(row.receipt_file_id)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-semibold text-[var(--gms-brand-primary)] hover:underline"
                        >
                            {copy.viewReceipt}
                        </a>
                    ) : (
                        <span className="text-xs text-[var(--gms-text-secondary)]">
                            {copy.noReceipt}
                        </span>
                    ),
            },
            {
                key: "recorded_by",
                header: copy.columns.recordedBy,
                renderCell: (row) => (
                    <span className="text-sm text-[var(--gms-text-secondary)]">
                        {row.recorded_by.full_name}
                    </span>
                ),
            },
            {
                key: "status",
                header: copy.columns.status,
                renderCell: (row) =>
                    row.voided_at ? (
                        <StatusBadge status="voided" />
                    ) : (
                        <StatusBadge status="active" />
                    ),
            },
            {
                key: "actions",
                header: copy.columns.actions,
                align: "right",
                renderCell: (row) =>
                    row.voided_at ? (
                        <span className="text-xs text-[var(--gms-text-secondary)]">
                            {en.ui.common.emptyValue}
                        </span>
                    ) : (
                        <div className="flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => openEditForm(row)}
                                className="rounded-lg border border-[var(--gms-border)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--gms-bg-surface-hover)]"
                            >
                                {copy.editButton}
                            </button>
                            <button
                                type="button"
                                onClick={() => setVoidTarget(row)}
                                className="rounded-lg border border-[var(--gms-status-danger)]/40 px-2.5 py-1 text-xs font-medium text-[var(--gms-status-danger-text)] hover:bg-[var(--gms-status-danger-bg)]"
                            >
                                {copy.voidButton}
                            </button>
                        </div>
                    ),
            },
        ],
        [copy, openEditForm],
    );

    if (!canManageExpenses) {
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
                    canManageExpenses={false}
                />
                <EmptyState
                    title={en.finance.restricted.title}
                    description={en.finance.restricted.expensesDescription}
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
                    { label: copy.title },
                ]}
                actions={
                    <button
                        type="button"
                        onClick={openCreateForm}
                        className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--gms-brand-primary-hover)]"
                    >
                        {copy.addButton}
                    </button>
                }
            />

            <FinanceSubNav
                canViewFinance={canViewFinance}
                canManageExpenses={canManageExpenses}
            />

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
                        className="shrink-0 text-xs font-semibold underline"
                    >
                        {en.ui.common.clear}
                    </button>
                </div>
            ) : null}

            {formOpen ? (
                <form
                    onSubmit={handleSubmit}
                    className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5"
                >
                    <h2 className="text-base font-semibold">
                        {editingExpense ? copy.form.editTitle : copy.form.createTitle}
                    </h2>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <label className="space-y-1 text-sm">
                            <span className="font-medium">{copy.form.categoryLabel}</span>
                            <select
                                value={category}
                                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                                className="block min-h-[42px] w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-3 text-sm"
                            >
                                {EXPENSE_CATEGORIES.map((item) => (
                                    <option key={item} value={item}>
                                        {en.finance.categories[item]}
                                    </option>
                                ))}
                            </select>
                            {formErrors.category ? (
                                <p className="text-xs text-[var(--gms-status-danger)]">
                                    {formErrors.category}
                                </p>
                            ) : null}
                        </label>

                        <label className="space-y-1 text-sm">
                            <span className="font-medium">{copy.form.amountLabel}</span>
                            <input
                                type="text"
                                inputMode="decimal"
                                placeholder={copy.form.amountPlaceholder}
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                className="block min-h-[42px] w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-3 text-sm tabular-nums"
                            />
                            {formErrors.amount ? (
                                <p className="text-xs text-[var(--gms-status-danger)]">
                                    {formErrors.amount}
                                </p>
                            ) : null}
                        </label>

                        <label className="space-y-1 text-sm">
                            <span className="font-medium">{copy.form.dateLabel}</span>
                            <input
                                type="date"
                                value={spentOn}
                                onChange={(e) => setSpentOn(e.target.value)}
                                className="block min-h-[42px] w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-3 text-sm"
                            />
                            {formErrors.spent_on ? (
                                <p className="text-xs text-[var(--gms-status-danger)]">
                                    {formErrors.spent_on}
                                </p>
                            ) : null}
                        </label>
                    </div>

                    <label className="block space-y-1 text-sm">
                        <span className="font-medium">{copy.form.descriptionLabel}</span>
                        <textarea
                            rows={2}
                            placeholder={copy.form.descriptionPlaceholder}
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            className="block w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-3 py-2 text-sm"
                        />
                        {formErrors.description ? (
                            <p className="text-xs text-[var(--gms-status-danger)]">
                                {formErrors.description}
                            </p>
                        ) : null}
                    </label>

                    <div className="space-y-2">
                        <FileUpload
                            key={uploadResetKey}
                            purpose="expense_receipt"
                            label={copy.form.receiptLabel}
                            autoUpload
                            onUploaded={(uploaded) => {
                                const parsedId = Number(uploaded.id);
                                if (Number.isInteger(parsedId) && parsedId > 0) {
                                    setReceiptFileId(parsedId);
                                }
                            }}
                            onError={(message) => {
                                setBanner({ tone: "danger", text: message });
                            }}
                        />

                        {receiptFileId !== null ? (
                            <div className="flex items-center justify-between rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-3 py-2 text-xs">
                                <span className="tabular-nums text-[var(--gms-text-secondary)]">
                                    {copy.form.receiptAttachedPrefix} {receiptFileId}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setReceiptFileId(null)}
                                    className="font-semibold text-[var(--gms-status-danger-text)] hover:underline"
                                >
                                    {copy.form.removeReceipt}
                                </button>
                            </div>
                        ) : null}
                    </div>

                    <div className="flex flex-wrap gap-2.5 pt-1">
                        <button
                            type="submit"
                            disabled={submitting}
                            className="min-h-[40px] rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--gms-brand-primary-hover)] disabled:opacity-50"
                        >
                            {submitting
                                ? copy.form.saving
                                : editingExpense
                                    ? copy.form.saveEdit
                                    : copy.form.saveCreate}
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setFormOpen(false);
                                setEditingExpense(null);
                            }}
                            disabled={submitting}
                            className="min-h-[40px] rounded-xl border border-[var(--gms-border)] px-4 text-sm font-medium hover:bg-[var(--gms-bg-surface-hover)]"
                        >
                            {copy.form.cancel}
                        </button>
                    </div>
                </form>
            ) : null}

            <DataTable
                columns={columns}
                rows={rows}
                getRowKey={(row) => row.id}
                isLoading={isLoading}
                errorMessage={errorMessage}
                onRetry={triggerReload}
                emptyTitle={hasFilters ? copy.filteredEmptyTitle : copy.emptyTitle}
                emptyDescription={
                    hasFilters ? copy.filteredEmptyDescription : copy.emptyDescription
                }
                pagination={pagination}
                onPageChange={(nextPage) => setPage(nextPage)}
                onLimitChange={(nextLimit) => {
                    setLimit(nextLimit);
                    setPage(1);
                }}
                filters={
                    <div className="flex flex-wrap items-center gap-2">
                        <select
                            aria-label={copy.filters.categoryAriaLabel}
                            value={categoryFilter}
                            onChange={(e) => {
                                setCategoryFilter(e.target.value);
                                setPage(1);
                            }}
                            className="min-h-[38px] rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-3 text-sm"
                        >
                            <option value="">{copy.filters.allCategories}</option>
                            {EXPENSE_CATEGORIES.map((item) => (
                                <option key={item} value={item}>
                                    {en.finance.categories[item]}
                                </option>
                            ))}
                        </select>

                        <input
                            type="date"
                            aria-label={copy.filters.fromLabel}
                            value={fromFilter}
                            onChange={(e) => {
                                setFromFilter(e.target.value);
                                setPage(1);
                            }}
                            className="min-h-[38px] rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-3 text-sm"
                        />
                        <input
                            type="date"
                            aria-label={copy.filters.toLabel}
                            value={toFilter}
                            onChange={(e) => {
                                setToFilter(e.target.value);
                                setPage(1);
                            }}
                            className="min-h-[38px] rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-3 text-sm"
                        />

                        {hasFilters ? (
                            <button
                                type="button"
                                onClick={() => {
                                    setCategoryFilter("");
                                    setFromFilter("");
                                    setToFilter("");
                                    setPage(1);
                                }}
                                className="min-h-[38px] rounded-xl border border-[var(--gms-border)] px-3 text-xs font-semibold hover:bg-[var(--gms-bg-surface-hover)]"
                            >
                                {copy.filters.clearFilters}
                            </button>
                        ) : null}
                    </div>
                }
            />

            <ConfirmDialog
                open={Boolean(voidTarget)}
                title={copy.voidDialog.title}
                description={copy.voidDialog.description}
                confirmLabel={copy.voidDialog.confirmLabel}
                variant="destructive"
                requireReason
                reasonLabel={copy.voidDialog.reasonLabel}
                reasonPlaceholder={copy.voidDialog.reasonPlaceholder}
                isLoading={voiding}
                onConfirm={handleVoidConfirm}
                onCancel={() => setVoidTarget(null)}
            />
        </div>
    );
}