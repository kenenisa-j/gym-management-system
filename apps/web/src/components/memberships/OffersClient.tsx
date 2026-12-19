"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
    DataTable,
    PageHeader,
    StatusBadge,
    type DataTableColumn,
} from "@/components/ui";
import { useApiQuery } from "@/hooks/useApiQuery";
import { ApiClientError } from "@/lib/api/errors";
import { proxyFetch } from "@/lib/api/proxy-client";
import { formatEtbString, getAddisTodayIso } from "@/lib/members/registration";
import {
    normalizeNonNegativeMoneyString,
    toApiMoneyNumber,
} from "@/lib/memberships/helpers";
import type {
    PaginatedOffersData,
    PaginatedPlansData,
    SpecialOfferRecord,
    SpecialOfferResponse,
} from "@/lib/memberships/types";
import { en } from "@/messages/en";
import { MembershipSubNav } from "./MembershipSubNav";

export interface OffersClientProps {
    canManagePlans: boolean;
}

export function OffersClient({ canManagePlans }: OffersClientProps) {
    const copy = en.memberships.offers;
    const today = useMemo(() => getAddisTodayIso(), []);

    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(20);
    const [planFilter, setPlanFilter] = useState("");
    const [activeFilter, setActiveFilter] = useState<"" | "true" | "false">("");
    const [banner, setBanner] = useState<{
        tone: "positive" | "danger";
        text: string;
    } | null>(null);

    const plansQuery = useApiQuery<PaginatedPlansData>({
        path: "plans",
        query: { limit: 100 },
    });

    const offersQuery = useApiQuery<PaginatedOffersData>({
        path: "plans/offers",
        query: {
            page,
            limit,
            planId: planFilter || undefined,
            isActive: activeFilter || undefined,
        },
    });

    const planNameMap = useMemo(() => {
        const map = new Map<string, string>();
        for (const plan of plansQuery.data?.items ?? []) {
            map.set(plan.id, plan.name);
        }
        return map;
    }, [plansQuery.data]);

    // Editor state
    const [editorOpen, setEditorOpen] = useState(false);
    const [editingOffer, setEditingOffer] = useState<SpecialOfferRecord | null>(
        null,
    );
    const [name, setName] = useState("");
    const [planId, setPlanId] = useState("");
    const [discountType, setDiscountType] = useState<"percent" | "amount">(
        "percent",
    );
    const [discountValue, setDiscountValue] = useState("");
    const [startsOn, setStartsOn] = useState(today);
    const [endsOn, setEndsOn] = useState(today);
    const [isActive, setIsActive] = useState(true);
    const [formError, setFormError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    function openCreate() {
        setEditingOffer(null);
        setName("");
        setPlanId("");
        setDiscountType("percent");
        setDiscountValue("");
        setStartsOn(today);
        setEndsOn(today);
        setIsActive(true);
        setFormError(null);
        setEditorOpen(true);
    }

    function openEdit(offer: SpecialOfferRecord) {
        setEditingOffer(offer);
        setName(offer.name);
        setStartsOn(offer.startsOn.slice(0, 10));
        setEndsOn(offer.endsOn.slice(0, 10));
        setIsActive(offer.isActive);
        setFormError(null);
        setEditorOpen(true);
    }

    async function handleSave(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (saving) return;

        if (name.trim().length < 2) {
            setFormError(copy.form.validationName);
            return;
        }
        if (endsOn < startsOn) {
            setFormError(copy.form.validationDates);
            return;
        }

        setSaving(true);
        setFormError(null);

        try {
            if (editingOffer) {
                await proxyFetch<SpecialOfferResponse>({
                    path: `plans/offers/${editingOffer.id}`,
                    method: "PATCH",
                    body: {
                        name: name.trim(),
                        startsOn,
                        endsOn,
                        isActive,
                    },
                });
            } else {
                const normalized = normalizeNonNegativeMoneyString(discountValue);
                const numeric = normalized ? toApiMoneyNumber(normalized) : 0;
                if (!normalized || numeric <= 0) {
                    setFormError(copy.form.validationDiscount);
                    setSaving(false);
                    return;
                }
                if (discountType === "percent" && numeric > 100) {
                    setFormError(copy.form.validationPercent);
                    setSaving(false);
                    return;
                }
                await proxyFetch<SpecialOfferResponse>({
                    path: "plans/offers",
                    method: "POST",
                    body: {
                        name: name.trim(),
                        planId: planId || null,
                        discountPercent: discountType === "percent" ? numeric : null,
                        discountAmount: discountType === "amount" ? numeric : null,
                        startsOn,
                        endsOn,
                        isActive,
                    },
                });
            }

            setEditorOpen(false);
            setBanner({
                tone: "positive",
                text: editingOffer
                    ? copy.form.updatedSuccess
                    : copy.form.createdSuccess,
            });
            await offersQuery.refetch();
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

    async function handleToggle(offer: SpecialOfferRecord) {
        try {
            await proxyFetch<SpecialOfferResponse>({
                path: `plans/offers/${offer.id}`,
                method: "PATCH",
                body: { isActive: !offer.isActive },
            });
            await offersQuery.refetch();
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

    const columns = useMemo<readonly DataTableColumn<SpecialOfferRecord>[]>(
        () => [
            {
                key: "name",
                header: copy.columns.name,
                renderCell: (row) => <span className="font-medium">{row.name}</span>,
            },
            {
                key: "planId",
                header: copy.columns.plan,
                renderCell: (row) =>
                    row.planId
                        ? row.planName ?? planNameMap.get(row.planId) ?? `Plan #${row.planId}`
                        : copy.allPlansBadge,
            },
            {
                key: "discount",
                header: copy.columns.discount,
                renderCell: (row) =>
                    row.discountPercent != null
                        ? `${row.discountPercent}%`
                        : formatEtbString(row.discountAmount),
            },
            {
                key: "period",
                header: copy.columns.period,
                renderCell: (row) => (
                    <span className="tabular-nums text-[var(--gms-text-secondary)]">
                        {row.startsOn.slice(0, 10)} – {row.endsOn.slice(0, 10)}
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
                        renderCell: (row: SpecialOfferRecord) => (
                            <div className="flex justify-end gap-1.5">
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
                                        void handleToggle(row);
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
        [canManagePlans, copy, planNameMap],
    );

    const inputClass =
        "block h-10 w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm focus:border-[var(--gms-brand-primary)] focus:outline-none";

    return (
        <div className="space-y-6">
            <PageHeader
                title={copy.title}
                subtitle={copy.subtitle}
                breadcrumbs={[
                    { label: en.memberships.breadcrumbHome, href: "/" },
                    { label: en.memberships.subNav.memberships, href: "/memberships" },
                    { label: en.memberships.subNav.offers },
                ]}
                actions={
                    canManagePlans ? (
                        <button
                            type="button"
                            onClick={openCreate}
                            className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--gms-brand-primary-hover)]"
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
                        void handleSave(event);
                    }}
                    className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5"
                >
                    <h2 className="text-base font-semibold">
                        {editingOffer ? copy.form.editHeading : copy.form.createHeading}
                    </h2>
                    {formError ? (
                        <p className="text-sm text-[var(--gms-status-danger-text)]">
                            {formError}
                        </p>
                    ) : null}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div>
                            <label className="mb-1 block text-sm font-medium">
                                {copy.form.nameLabel} *
                            </label>
                            <input
                                type="text"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder={copy.form.namePlaceholder}
                                className={inputClass}
                            />
                        </div>

                        {!editingOffer ? (
                            <>
                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        {copy.form.planLabel}
                                    </label>
                                    <select
                                        value={planId}
                                        onChange={(e) => setPlanId(e.target.value)}
                                        className={inputClass}
                                    >
                                        <option value="">{copy.form.allPlansOption}</option>
                                        {(plansQuery.data?.items ?? []).map((plan) => (
                                            <option key={plan.id} value={plan.id}>
                                                {plan.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        {copy.form.discountTypeLabel}
                                    </label>
                                    <select
                                        value={discountType}
                                        onChange={(e) =>
                                            setDiscountType(e.target.value as "percent" | "amount")
                                        }
                                        className={inputClass}
                                    >
                                        <option value="percent">{copy.form.typePercent}</option>
                                        <option value="amount">{copy.form.typeAmount}</option>
                                    </select>
                                </div>

                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        {discountType === "percent"
                                            ? copy.form.discountPercentLabel
                                            : copy.form.discountAmountLabel}{" "}
                                        *
                                    </label>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={discountValue}
                                        onChange={(e) => setDiscountValue(e.target.value)}
                                        className={inputClass}
                                    />
                                </div>
                            </>
                        ) : (
                            <p className="text-xs text-[var(--gms-text-secondary)] sm:col-span-2 lg:col-span-2">
                                {copy.form.editDiscountNote}
                            </p>
                        )}

                        <div>
                            <label className="mb-1 block text-sm font-medium">
                                {copy.form.startsOnLabel} *
                            </label>
                            <input
                                type="date"
                                value={startsOn}
                                onChange={(e) => setStartsOn(e.target.value)}
                                className={inputClass}
                            />
                        </div>

                        <div>
                            <label className="mb-1 block text-sm font-medium">
                                {copy.form.endsOnLabel} *
                            </label>
                            <input
                                type="date"
                                value={endsOn}
                                onChange={(e) => setEndsOn(e.target.value)}
                                className={inputClass}
                            />
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-2 text-sm">
                            <input
                                type="checkbox"
                                checked={isActive}
                                onChange={(e) => setIsActive(e.target.checked)}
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
                </form>
            ) : null}

            <DataTable
                columns={columns}
                rows={offersQuery.data?.items ?? []}
                getRowKey={(row) => row.id}
                isLoading={offersQuery.isLoading}
                errorMessage={offersQuery.errorMessage}
                onRetry={() => {
                    void offersQuery.refetch();
                }}
                emptyTitle={copy.emptyTitle}
                emptyDescription={copy.emptyDescription}
                pagination={offersQuery.data?.pagination}
                onPageChange={setPage}
                onLimitChange={(next) => {
                    setLimit(next);
                    setPage(1);
                }}
                filters={
                    <>
                        <select
                            value={planFilter}
                            onChange={(e) => {
                                setPlanFilter(e.target.value);
                                setPage(1);
                            }}
                            className="h-10 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm"
                        >
                            <option value="">{copy.filterAllPlans}</option>
                            {(plansQuery.data?.items ?? []).map((plan) => (
                                <option key={plan.id} value={plan.id}>
                                    {plan.name}
                                </option>
                            ))}
                        </select>
                        <select
                            value={activeFilter}
                            onChange={(e) => {
                                setActiveFilter(e.target.value as "" | "true" | "false");
                                setPage(1);
                            }}
                            className="h-10 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm"
                        >
                            <option value="">{copy.filterAllStatuses}</option>
                            <option value="true">{en.memberships.plans.filterActive}</option>
                            <option value="false">{en.memberships.plans.filterInactive}</option>
                        </select>
                    </>
                }
            />
        </div>
    );
}