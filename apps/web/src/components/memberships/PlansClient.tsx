"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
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
import {
    normalizeNonNegativeMoneyString,
    PLAN_DURATION_PRESETS,
    toApiMoneyNumber,
} from "@/lib/memberships/helpers";
import type {
    PaginatedPlansData,
    PlanRecord,
    PlanResponse,
    PlanSortBy,
    PlanTranslationLang,
} from "@/lib/memberships/types";
import { en } from "@/messages/en";
import { MembershipSubNav } from "./MembershipSubNav";

export interface PlansClientProps {
    canManagePlans: boolean;
}

export function PlansClient({ canManagePlans }: PlansClientProps) {
    const copy = en.memberships.plans;

    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(20);
    const [search, setSearch] = useState("");
    const [activeFilter, setActiveFilter] = useState<"" | "true" | "false">("");
    const [sortBy, setSortBy] = useState<PlanSortBy>("price");
    const [sortOrder, setSortOrder] = useState<SortDirection>("asc");

    const [banner, setBanner] = useState<{
        tone: "positive" | "danger";
        text: string;
    } | null>(null);

    const query = useMemo(
        () => ({
            page,
            limit,
            search: search.trim() || undefined,
            isActive: activeFilter || undefined,
            sortBy,
            sortOrder,
        }),
        [page, limit, search, activeFilter, sortBy, sortOrder],
    );

    const plansQuery = useApiQuery<PaginatedPlansData>({
        path: "plans",
        query,
    });

    // Create/Edit drawer state
    const [editorOpen, setEditorOpen] = useState(false);
    const [editingPlan, setEditingPlan] = useState<PlanRecord | null>(null);
    const [formName, setFormName] = useState("");
    const [formDuration, setFormDuration] = useState("30");
    const [formPrice, setFormPrice] = useState("");
    const [formDescription, setFormDescription] = useState("");
    const [formBenefits, setFormBenefits] = useState("");
    const [formIsActive, setFormIsActive] = useState(true);
    const [formError, setFormError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    // Translation drawer state
    const [transPlan, setTransPlan] = useState<PlanRecord | null>(null);
    const [transLang, setTransLang] = useState<PlanTranslationLang>("am");
    const [transName, setTransName] = useState("");
    const [transDescription, setTransDescription] = useState("");
    const [transSaving, setTransSaving] = useState(false);

    function openCreate() {
        setEditingPlan(null);
        setFormName("");
        setFormDuration("30");
        setFormPrice("");
        setFormDescription("");
        setFormBenefits("");
        setFormIsActive(true);
        setFormError(null);
        setTransPlan(null);
        setEditorOpen(true);
    }

    function openEdit(plan: PlanRecord) {
        setEditingPlan(plan);
        setFormName(plan.name);
        setFormDuration(String(plan.durationDays));
        setFormPrice(String(plan.price));
        setFormDescription(plan.description ?? "");
        setFormBenefits((plan.benefits ?? []).join("\n"));
        setFormIsActive(plan.isActive);
        setFormError(null);
        setTransPlan(null);
        setEditorOpen(true);
    }

    async function handleSavePlan(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (saving) return;

        const trimmedName = formName.trim();
        const duration = Number(formDuration);
        const normalizedPrice = normalizeNonNegativeMoneyString(formPrice);

        if (trimmedName.length < 2) {
            setFormError(copy.form.validationName);
            return;
        }
        if (!Number.isInteger(duration) || duration < 1 || duration > 3650) {
            setFormError(copy.form.validationDuration);
            return;
        }
        if (!normalizedPrice) {
            setFormError(copy.form.validationPrice);
            return;
        }

        const benefits = formBenefits
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean);

        setSaving(true);
        setFormError(null);

        try {
            const body = {
                name: trimmedName,
                durationDays: duration,
                price: toApiMoneyNumber(normalizedPrice),
                description: formDescription.trim() || null,
                benefits,
                isActive: formIsActive,
            };

            await proxyFetch<PlanResponse>({
                path: editingPlan ? `plans/${editingPlan.id}` : "plans",
                method: editingPlan ? "PATCH" : "POST",
                body,
            });

            setEditorOpen(false);
            setBanner({
                tone: "positive",
                text: editingPlan ? copy.form.updatedSuccess : copy.form.createdSuccess,
            });
            await plansQuery.refetch();
        } catch (caught) {
            setFormError(
                caught instanceof ApiClientError
                    ? caught.message
                    : en.auth.errors.UNKNOWN_ERROR,
            );
        } finally {
            setSaving(false);
        }
    }

    async function handleToggleActive(plan: PlanRecord) {
        try {
            await proxyFetch<PlanResponse>({
                path: `plans/${plan.id}/${plan.isActive ? "deactivate" : "activate"}`,
                method: "POST",
            });
            setBanner({ tone: "positive", text: copy.form.statusSuccess });
            await plansQuery.refetch();
        } catch (caught) {
            setBanner({
                tone: "danger",
                text:
                    caught instanceof ApiClientError
                        ? caught.message
                        : en.auth.errors.UNKNOWN_ERROR,
            });
        }
    }

    async function handleSaveTranslation(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!transPlan || transSaving) return;
        if (!transName.trim()) {
            setBanner({ tone: "danger", text: copy.translations.validationName });
            return;
        }
        setTransSaving(true);
        try {
            await proxyFetch({
                path: `plans/${transPlan.id}/translations/${transLang}`,
                method: "PUT",
                body: {
                    name: transName.trim(),
                    description: transDescription.trim() || null,
                },
            });
            setBanner({ tone: "positive", text: copy.translations.savedSuccess });
            setTransPlan(null);
        } catch (caught) {
            setBanner({
                tone: "danger",
                text:
                    caught instanceof ApiClientError
                        ? caught.message
                        : en.auth.errors.UNKNOWN_ERROR,
            });
        } finally {
            setTransSaving(false);
        }
    }

    const columns = useMemo<readonly DataTableColumn<PlanRecord>[]>(
        () => [
            {
                key: "name",
                header: copy.columns.name,
                sortKey: "name",
                renderCell: (row) => (
                    <div>
                        <p className="font-medium text-[var(--gms-text-primary)]">
                            {row.name}
                        </p>
                        {row.description ? (
                            <p className="line-clamp-1 text-xs text-[var(--gms-text-secondary)]">
                                {row.description}
                            </p>
                        ) : null}
                    </div>
                ),
            },
            {
                key: "durationDays",
                header: copy.columns.duration,
                sortKey: "durationDays",
                renderCell: (row) => (
                    <span className="tabular-nums">
                        {row.durationDays} {copy.daysSuffix}
                    </span>
                ),
            },
            {
                key: "price",
                header: copy.columns.price,
                sortKey: "price",
                align: "right",
                renderCell: (row) => (
                    <span className="font-semibold tabular-nums">
                        {formatEtbString(row.price)}
                    </span>
                ),
            },
            {
                key: "isActive",
                header: copy.columns.status,
                renderCell: (row) => (
                    <StatusBadge
                        status={row.isActive ? "active" : "inactive"}
                        tone={row.isActive ? "positive" : "neutral"}
                    />
                ),
            },
            ...(canManagePlans
                ? [
                    {
                        key: "actions",
                        header: copy.columns.actions,
                        align: "right" as const,
                        renderCell: (row: PlanRecord) => (
                            <div className="flex flex-wrap justify-end gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => openEdit(row)}
                                    className="rounded-lg border border-[var(--gms-border)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--gms-bg-surface-hover)]"
                                >
                                    {copy.editButton}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setEditorOpen(false);
                                        setTransPlan(row);
                                        setTransLang("am");
                                        setTransName("");
                                        setTransDescription("");
                                    }}
                                    className="rounded-lg border border-[var(--gms-border)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--gms-bg-surface-hover)]"
                                >
                                    {copy.translationsButton}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        void handleToggleActive(row);
                                    }}
                                    className="rounded-lg border border-[var(--gms-border)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--gms-bg-surface-hover)]"
                                >
                                    {row.isActive ? copy.deactivateButton : copy.activateButton}
                                </button>
                            </div>
                        ),
                    },
                ]
                : []),
        ],
        [canManagePlans, copy],
    );

    const inputClass =
        "block h-10 w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm text-[var(--gms-text-primary)] focus:border-[var(--gms-brand-primary)] focus:outline-none";

    return (
        <div className="space-y-6">
            <PageHeader
                title={copy.title}
                subtitle={copy.subtitle}
                breadcrumbs={[
                    { label: en.memberships.breadcrumbHome, href: "/" },
                    { label: en.memberships.subNav.memberships, href: "/memberships" },
                    { label: en.memberships.subNav.plans },
                ]}
                actions={
                    canManagePlans ? (
                        <button
                            type="button"
                            onClick={openCreate}
                            className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--gms-brand-primary-hover)]"
                        >
                            {copy.createButton}
                        </button>
                    ) : undefined
                }
            />

            <MembershipSubNav canManagePlans={canManagePlans} />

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

            {editorOpen && canManagePlans ? (
                <form
                    onSubmit={(event) => {
                        void handleSavePlan(event);
                    }}
                    className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5"
                >
                    <h2 className="text-base font-semibold">
                        {editingPlan ? copy.form.editHeading : copy.form.createHeading}
                    </h2>
                    {formError ? (
                        <p className="text-sm text-[var(--gms-status-danger-text)]">
                            {formError}
                        </p>
                    ) : null}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div>
                            <label className="mb-1 block text-sm font-medium">
                                {copy.form.nameLabel} *
                            </label>
                            <input
                                type="text"
                                value={formName}
                                onChange={(e) => setFormName(e.target.value)}
                                placeholder={copy.form.namePlaceholder}
                                className={inputClass}
                            />
                        </div>
                        <div>
                            <label className="mb-1 block text-sm font-medium">
                                {copy.form.durationLabel} *
                            </label>
                            <input
                                type="number"
                                min={1}
                                max={3650}
                                value={formDuration}
                                onChange={(e) => setFormDuration(e.target.value)}
                                className={inputClass}
                            />
                        </div>
                        <div>
                            <label className="mb-1 block text-sm font-medium">
                                {copy.form.priceLabel} *
                            </label>
                            <input
                                type="text"
                                inputMode="decimal"
                                value={formPrice}
                                onChange={(e) => setFormPrice(e.target.value)}
                                placeholder={copy.form.pricePlaceholder}
                                className={inputClass}
                            />
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-[var(--gms-text-secondary)]">
                            {copy.form.presetsLabel}:
                        </span>
                        {PLAN_DURATION_PRESETS.map((preset) => (
                            <button
                                key={preset.days}
                                type="button"
                                onClick={() => setFormDuration(String(preset.days))}
                                className="rounded-lg border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--gms-bg-surface-hover)]"
                            >
                                {preset.label} ({preset.days})
                            </button>
                        ))}
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                            <label className="mb-1 block text-sm font-medium">
                                {copy.form.descriptionLabel}
                            </label>
                            <textarea
                                rows={3}
                                value={formDescription}
                                onChange={(e) => setFormDescription(e.target.value)}
                                placeholder={copy.form.descriptionPlaceholder}
                                className="block w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 py-2 text-sm focus:border-[var(--gms-brand-primary)] focus:outline-none"
                            />
                        </div>
                        <div>
                            <label className="mb-1 block text-sm font-medium">
                                {copy.form.benefitsLabel}
                            </label>
                            <textarea
                                rows={3}
                                value={formBenefits}
                                onChange={(e) => setFormBenefits(e.target.value)}
                                placeholder={copy.form.benefitsPlaceholder}
                                className="block w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 py-2 text-sm focus:border-[var(--gms-brand-primary)] focus:outline-none"
                            />
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-2 text-sm">
                            <input
                                type="checkbox"
                                checked={formIsActive}
                                onChange={(e) => setFormIsActive(e.target.checked)}
                                className="h-4 w-4 rounded"
                            />
                            <span>{copy.form.activeLabel}</span>
                        </label>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={() => setEditorOpen(false)}
                                className="min-h-[40px] rounded-xl border border-[var(--gms-border)] px-4 text-sm font-medium"
                            >
                                {en.ui.common.cancel}
                            </button>
                            <button
                                type="submit"
                                disabled={saving}
                                className="min-h-[40px] rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-50"
                            >
                                {saving ? copy.form.savingButton : copy.form.saveButton}
                            </button>
                        </div>
                    </div>
                    <p className="text-xs text-[var(--gms-text-secondary)]">
                        {copy.form.priceRuleNote}
                    </p>
                </form>
            ) : null}

            {transPlan && canManagePlans ? (
                <form
                    onSubmit={(event) => {
                        void handleSaveTranslation(event);
                    }}
                    className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5"
                >
                    <div>
                        <h2 className="text-base font-semibold">
                            {copy.translations.heading}: {transPlan.name}
                        </h2>
                        <p className="text-xs text-[var(--gms-text-secondary)]">
                            {copy.translations.subtitle}
                        </p>
                    </div>
                    <div className="flex gap-2">
                        {(["am", "om"] as const).map((lang) => (
                            <button
                                key={lang}
                                type="button"
                                onClick={() => setTransLang(lang)}
                                className={`rounded-xl border px-3 py-1.5 text-sm font-medium ${transLang === lang
                                        ? "border-[var(--gms-brand-primary)] bg-[var(--gms-brand-primary-soft)] text-[var(--gms-brand-primary)]"
                                        : "border-[var(--gms-border)]"
                                    }`}
                            >
                                {lang === "am"
                                    ? copy.translations.langAm
                                    : copy.translations.langOm}
                            </button>
                        ))}
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                            <label className="mb-1 block text-sm font-medium">
                                {copy.translations.nameLabel} *
                            </label>
                            <input
                                type="text"
                                value={transName}
                                onChange={(e) => setTransName(e.target.value)}
                                className={inputClass}
                            />
                        </div>
                        <div>
                            <label className="mb-1 block text-sm font-medium">
                                {copy.translations.descriptionLabel}
                            </label>
                            <input
                                type="text"
                                value={transDescription}
                                onChange={(e) => setTransDescription(e.target.value)}
                                className={inputClass}
                            />
                        </div>
                    </div>
                    <div className="flex gap-2">
                        <button
                            type="submit"
                            disabled={transSaving}
                            className="min-h-[40px] rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-50"
                        >
                            {transSaving
                                ? copy.translations.savingButton
                                : copy.translations.saveButton}
                        </button>
                        <button
                            type="button"
                            onClick={() => setTransPlan(null)}
                            className="min-h-[40px] rounded-xl border border-[var(--gms-border)] px-4 text-sm font-medium"
                        >
                            {en.ui.common.cancel}
                        </button>
                    </div>
                </form>
            ) : null}

            <DataTable
                columns={columns}
                rows={plansQuery.data?.items ?? []}
                getRowKey={(row) => row.id}
                isLoading={plansQuery.isLoading}
                errorMessage={plansQuery.errorMessage}
                onRetry={() => {
                    void plansQuery.refetch();
                }}
                emptyTitle={copy.emptyTitle}
                emptyDescription={copy.emptyDescription}
                pagination={plansQuery.data?.pagination}
                onPageChange={setPage}
                onLimitChange={(next) => {
                    setLimit(next);
                    setPage(1);
                }}
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSortChange={(key, order) => {
                    setSortBy(key as PlanSortBy);
                    setSortOrder(order);
                    setPage(1);
                }}
                searchValue={search}
                searchPlaceholder={copy.searchPlaceholder}
                onSearchChange={(val) => {
                    setSearch(val);
                    setPage(1);
                }}
                filters={
                    <select
                        value={activeFilter}
                        onChange={(e) => {
                            setActiveFilter(e.target.value as "" | "true" | "false");
                            setPage(1);
                        }}
                        className="h-10 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm"
                    >
                        <option value="">{copy.filterAll}</option>
                        <option value="true">{copy.filterActive}</option>
                        <option value="false">{copy.filterInactive}</option>
                    </select>
                }
            />
        </div>
    );
}