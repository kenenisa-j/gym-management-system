"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import {
    ConfirmDialog,
    ErrorState,
    PageHeader,
    StatusBadge,
} from "@/components/ui";
import { useApiQuery } from "@/hooks/useApiQuery";
import { ApiClientError } from "@/lib/api/errors";
import { proxyFetch } from "@/lib/api/proxy-client";
import { formatEtbString, getAddisTodayIso } from "@/lib/members/registration";
import {
    formatOverlapErrorMessage,
    getDefaultRenewalStartDate,
    normalizeNonNegativeMoneyString,
    toApiMoneyNumber,
} from "@/lib/memberships/helpers";
import type {
    MembershipResponse,
    PaginatedPlansData,
} from "@/lib/memberships/types";
import { en } from "@/messages/en";

export interface MembershipDetailClientProps {
    membershipId: string;
    canManageMemberships: boolean;
    canManagePlans: boolean;
}

type ActiveAction = "renew" | "extend" | "freeze" | "unfreeze" | null;

export function MembershipDetailClient({
    membershipId,
    canManageMemberships,
    canManagePlans,
}: MembershipDetailClientProps) {
    const router = useRouter();
    const copy = en.memberships.detail;
    const today = useMemo(() => getAddisTodayIso(), []);

    const [banner, setBanner] = useState<{
        tone: "positive" | "danger";
        text: string;
    } | null>(null);
    const [activeAction, setActiveAction] = useState<ActiveAction>(null);
    const [submitting, setSubmitting] = useState(false);
    const [cancelOpen, setCancelOpen] = useState(false);

    // Action form fields
    const [renewPlanId, setRenewPlanId] = useState("");
    const [renewStartDate, setRenewStartDate] = useState(today);
    const [renewPriceOverride, setRenewPriceOverride] = useState("");

    const [extendDays, setExtendDays] = useState("7");
    const [extendReason, setExtendReason] = useState("");

    const [freezeStart, setFreezeStart] = useState(today);
    const [freezeEnd, setFreezeEnd] = useState("");
    const [freezeReason, setFreezeReason] = useState("");

    const [unfreezeDate, setUnfreezeDate] = useState(today);

    const detailQuery = useApiQuery<MembershipResponse>({
        path: `memberships/${membershipId}`,
    });

    const plansQuery = useApiQuery<PaginatedPlansData>({
        path: "plans",
        query: { limit: 100, isActive: true },
        enabled: activeAction === "renew" && canManageMemberships,
    });

    const ms = detailQuery.data?.membership;

    function openAction(action: ActiveAction) {
        setBanner(null);
        if (action === "renew" && ms) {
            setRenewPlanId(ms.planId);
            setRenewStartDate(getDefaultRenewalStartDate(ms.endDate, today));
            setRenewPriceOverride("");
        }
        if (action === "extend") {
            setExtendDays("7");
            setExtendReason("");
        }
        if (action === "freeze") {
            setFreezeStart(today);
            setFreezeEnd("");
            setFreezeReason("");
        }
        if (action === "unfreeze") {
            setUnfreezeDate(today);
        }
        setActiveAction(action);
    }

    async function handleRenew(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!ms || submitting) return;

        let priceOverrideNum: number | undefined;
        if (canManagePlans && renewPriceOverride.trim()) {
            const normalized = normalizeNonNegativeMoneyString(renewPriceOverride);
            if (!normalized) {
                setBanner({ tone: "danger", text: copy.dialogs.validationPrice });
                return;
            }
            priceOverrideNum = toApiMoneyNumber(normalized);
        }

        setSubmitting(true);
        try {
            const res = await proxyFetch<MembershipResponse>({
                path: `memberships/${membershipId}/renew`,
                method: "POST",
                body: {
                    ...(renewPlanId ? { planId: renewPlanId } : {}),
                    startDate: renewStartDate || undefined,
                    ...(priceOverrideNum !== undefined
                        ? { priceOverride: priceOverrideNum }
                        : {}),
                },
            });
            setActiveAction(null);
            setBanner({ tone: "positive", text: copy.dialogs.renewSuccess });
            if (res.data.membership.id && res.data.membership.id !== membershipId) {
                router.push(`/memberships/${res.data.membership.id}`);
                return;
            }
            await detailQuery.refetch();
        } catch (caught) {
            setBanner({
                tone: "danger",
                text:
                    caught instanceof ApiClientError
                        ? formatOverlapErrorMessage(caught)
                        : en.auth.errors.UNKNOWN_ERROR,
            });
        } finally {
            setSubmitting(false);
        }
    }

    async function handleExtend(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (submitting) return;
        const days = Number(extendDays);
        if (!Number.isInteger(days) || days < 1 || days > 3650) {
            setBanner({ tone: "danger", text: copy.dialogs.validationDays });
            return;
        }
        if (extendReason.trim().length < 2) {
            setBanner({ tone: "danger", text: copy.dialogs.validationReason });
            return;
        }
        setSubmitting(true);
        try {
            await proxyFetch<MembershipResponse>({
                path: `memberships/${membershipId}/extend`,
                method: "POST",
                body: { extraDays: days, reason: extendReason.trim() },
            });
            setActiveAction(null);
            setBanner({ tone: "positive", text: copy.dialogs.extendSuccess });
            await detailQuery.refetch();
        } catch (caught) {
            setBanner({
                tone: "danger",
                text:
                    caught instanceof ApiClientError
                        ? formatOverlapErrorMessage(caught)
                        : en.auth.errors.UNKNOWN_ERROR,
            });
        } finally {
            setSubmitting(false);
        }
    }

    async function handleFreeze(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (submitting) return;
        if (freezeEnd && freezeEnd < freezeStart) {
            setBanner({ tone: "danger", text: copy.dialogs.validationDates });
            return;
        }
        if (freezeReason.trim().length < 2) {
            setBanner({ tone: "danger", text: copy.dialogs.validationReason });
            return;
        }
        setSubmitting(true);
        try {
            await proxyFetch<MembershipResponse>({
                path: `memberships/${membershipId}/freeze`,
                method: "POST",
                body: {
                    freezeStart: freezeStart || undefined,
                    freezeEnd: freezeEnd || null,
                    reason: freezeReason.trim(),
                },
            });
            setActiveAction(null);
            setBanner({ tone: "positive", text: copy.dialogs.freezeSuccess });
            await detailQuery.refetch();
        } catch (caught) {
            setBanner({
                tone: "danger",
                text:
                    caught instanceof ApiClientError
                        ? formatOverlapErrorMessage(caught)
                        : en.auth.errors.UNKNOWN_ERROR,
            });
        } finally {
            setSubmitting(false);
        }
    }

    async function handleUnfreeze(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!ms || submitting) return;
        const prevEnd = ms.endDate.slice(0, 10);
        setSubmitting(true);
        try {
            const res = await proxyFetch<MembershipResponse>({
                path: `memberships/${membershipId}/unfreeze`,
                method: "POST",
                body: { unfreezeDate: unfreezeDate || undefined },
            });
            const nextEnd = res.data.membership.endDate.slice(0, 10);
            setActiveAction(null);
            setBanner({
                tone: "positive",
                text: `${copy.dialogs.unfreezeSuccess} (${prevEnd} → ${nextEnd})`,
            });
            await detailQuery.refetch();
        } catch (caught) {
            setBanner({
                tone: "danger",
                text:
                    caught instanceof ApiClientError
                        ? formatOverlapErrorMessage(caught)
                        : en.auth.errors.UNKNOWN_ERROR,
            });
        } finally {
            setSubmitting(false);
        }
    }

    async function handleCancelConfirm(reason?: string) {
        if (submitting || !reason) return;
        setSubmitting(true);
        try {
            await proxyFetch<MembershipResponse>({
                path: `memberships/${membershipId}/cancel`,
                method: "POST",
                body: { reason },
            });
            setCancelOpen(false);
            setBanner({ tone: "positive", text: copy.dialogs.cancelSuccess });
            await detailQuery.refetch();
        } catch (caught) {
            setCancelOpen(false);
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

    if (detailQuery.isLoading) {
        return (
            <div className="h-48 animate-pulse rounded-2xl bg-[var(--gms-bg-surface-hover)]" />
        );
    }

    if (detailQuery.errorMessage || !ms) {
        return (
            <div className="space-y-4">
                <Link
                    href="/memberships"
                    className="inline-flex min-h-[38px] items-center rounded-xl border border-[var(--gms-border)] px-3.5 text-sm font-medium"
                >
                    {copy.backToList}
                </Link>
                <ErrorState
                    message={detailQuery.errorMessage ?? en.auth.errors.NOT_FOUND}
                    onRetry={() => {
                        void detailQuery.refetch();
                    }}
                />
            </div>
        );
    }

    const memberName =
        ms.member?.fullName ?? ms.memberFullName ?? ms.memberName ?? `Member #${ms.memberId}`;
    const collected = ms.balance?.collected ?? "0.00";
    const outstanding = ms.balance?.outstanding ?? "0.00";
    const inputClass =
        "block h-10 w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm focus:border-[var(--gms-brand-primary)] focus:outline-none";

    return (
        <div className="space-y-6">
            <PageHeader
                title={`${ms.planName} — ${memberName}`}
                subtitle={`${ms.startDate.slice(0, 10)} – ${ms.endDate.slice(0, 10)}`}
                breadcrumbs={[
                    { label: en.memberships.breadcrumbHome, href: "/" },
                    { label: en.memberships.subNav.memberships, href: "/memberships" },
                    { label: `#${ms.id}` },
                ]}
                actions={<StatusBadge status={ms.status} />}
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
                        className="text-xs font-semibold underline"
                    >
                        {en.ui.common.clear}
                    </button>
                </div>
            ) : null}

            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4">
                    <p className="text-xs text-[var(--gms-text-secondary)]">{copy.memberLabel}</p>
                    <Link
                        href={`/members/${ms.memberId}`}
                        className="mt-1 block font-semibold text-[var(--gms-brand-primary)] hover:underline"
                    >
                        {memberName}
                    </Link>
                </div>
                <div className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4">
                    <p className="text-xs text-[var(--gms-text-secondary)]">{copy.priceLabel}</p>
                    <p className="mt-1 font-semibold tabular-nums">{formatEtbString(ms.priceCharged)}</p>
                </div>
                <div className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4">
                    <p className="text-xs text-[var(--gms-text-secondary)]">{copy.collectedLabel}</p>
                    <p className="mt-1 font-semibold tabular-nums">{formatEtbString(collected)}</p>
                </div>
                <div className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4">
                    <p className="text-xs text-[var(--gms-text-secondary)]">{copy.outstandingLabel}</p>
                    <p className="mt-1 font-semibold tabular-nums">{formatEtbString(outstanding)}</p>
                </div>
            </section>

            {canManageMemberships && ms.status !== "cancelled" ? (
                <section className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5">
                    <h2 className="text-base font-semibold">{copy.actionsHeading}</h2>
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            onClick={() => openAction("renew")}
                            className="min-h-[40px] rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--gms-brand-primary-hover)]"
                        >
                            {copy.renewButton}
                        </button>
                        <button
                            type="button"
                            onClick={() => openAction("extend")}
                            className="min-h-[40px] rounded-xl border border-[var(--gms-border)] px-4 text-sm font-medium hover:bg-[var(--gms-bg-surface-hover)]"
                        >
                            {copy.extendButton}
                        </button>
                        {ms.status === "frozen" ? (
                            <button
                                type="button"
                                onClick={() => openAction("unfreeze")}
                                className="min-h-[40px] rounded-xl border border-[var(--gms-border)] px-4 text-sm font-medium hover:bg-[var(--gms-bg-surface-hover)]"
                            >
                                {copy.unfreezeButton}
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={() => openAction("freeze")}
                                className="min-h-[40px] rounded-xl border border-[var(--gms-border)] px-4 text-sm font-medium hover:bg-[var(--gms-bg-surface-hover)]"
                            >
                                {copy.freezeButton}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setCancelOpen(true)}
                            className="min-h-[40px] rounded-xl border border-[var(--gms-status-danger)]/40 px-4 text-sm font-medium text-[var(--gms-status-danger-text)] hover:bg-[var(--gms-status-danger-bg)]"
                        >
                            {copy.cancelButton}
                        </button>
                    </div>

                    {activeAction === "renew" ? (
                        <form
                            onSubmit={(e) => {
                                void handleRenew(e);
                            }}
                            className="grid grid-cols-1 gap-4 border-t border-[var(--gms-border)] pt-4 sm:grid-cols-3"
                        >
                            <div>
                                <label className="mb-1 block text-sm font-medium">
                                    {copy.dialogs.renewPlanLabel}
                                </label>
                                <select
                                    value={renewPlanId}
                                    onChange={(e) => setRenewPlanId(e.target.value)}
                                    className={inputClass}
                                >
                                    {(plansQuery.data?.items ?? []).map((p) => (
                                        <option key={p.id} value={p.id}>
                                            {p.name} ({formatEtbString(p.price)})
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="mb-1 block text-sm font-medium">
                                    {copy.dialogs.renewStartLabel}
                                </label>
                                <input
                                    type="date"
                                    value={renewStartDate}
                                    onChange={(e) => setRenewStartDate(e.target.value)}
                                    className={inputClass}
                                />
                            </div>
                            {canManagePlans ? (
                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        {copy.dialogs.renewPriceOverrideLabel}
                                    </label>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={renewPriceOverride}
                                        onChange={(e) => setRenewPriceOverride(e.target.value)}
                                        className={inputClass}
                                    />
                                </div>
                            ) : null}
                            <div className="flex gap-2 sm:col-span-3">
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="min-h-[40px] rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-50"
                                >
                                    {copy.dialogs.renewSubmit}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setActiveAction(null)}
                                    className="min-h-[40px] rounded-xl border border-[var(--gms-border)] px-4 text-sm"
                                >
                                    {en.ui.common.cancel}
                                </button>
                            </div>
                        </form>
                    ) : null}

                    {activeAction === "extend" ? (
                        <form
                            onSubmit={(e) => {
                                void handleExtend(e);
                            }}
                            className="grid grid-cols-1 gap-4 border-t border-[var(--gms-border)] pt-4 sm:grid-cols-2"
                        >
                            <div>
                                <label className="mb-1 block text-sm font-medium">
                                    {copy.dialogs.extendDaysLabel} *
                                </label>
                                <input
                                    type="number"
                                    min={1}
                                    max={3650}
                                    value={extendDays}
                                    onChange={(e) => setExtendDays(e.target.value)}
                                    className={inputClass}
                                />
                            </div>
                            <div>
                                <label className="mb-1 block text-sm font-medium">
                                    {copy.dialogs.extendReasonLabel} *
                                </label>
                                <input
                                    type="text"
                                    value={extendReason}
                                    onChange={(e) => setExtendReason(e.target.value)}
                                    className={inputClass}
                                />
                            </div>
                            <div className="flex gap-2 sm:col-span-2">
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="min-h-[40px] rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-50"
                                >
                                    {copy.dialogs.extendSubmit}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setActiveAction(null)}
                                    className="min-h-[40px] rounded-xl border border-[var(--gms-border)] px-4 text-sm"
                                >
                                    {en.ui.common.cancel}
                                </button>
                            </div>
                        </form>
                    ) : null}

                    {activeAction === "freeze" ? (
                        <form
                            onSubmit={(e) => {
                                void handleFreeze(e);
                            }}
                            className="grid grid-cols-1 gap-4 border-t border-[var(--gms-border)] pt-4 sm:grid-cols-3"
                        >
                            <div>
                                <label className="mb-1 block text-sm font-medium">
                                    {copy.dialogs.freezeStartLabel}
                                </label>
                                <input
                                    type="date"
                                    value={freezeStart}
                                    onChange={(e) => setFreezeStart(e.target.value)}
                                    className={inputClass}
                                />
                            </div>
                            <div>
                                <label className="mb-1 block text-sm font-medium">
                                    {copy.dialogs.freezeEndLabel}
                                </label>
                                <input
                                    type="date"
                                    value={freezeEnd}
                                    onChange={(e) => setFreezeEnd(e.target.value)}
                                    className={inputClass}
                                />
                            </div>
                            <div>
                                <label className="mb-1 block text-sm font-medium">
                                    {copy.dialogs.freezeReasonLabel} *
                                </label>
                                <input
                                    type="text"
                                    value={freezeReason}
                                    onChange={(e) => setFreezeReason(e.target.value)}
                                    className={inputClass}
                                />
                            </div>
                            <div className="flex gap-2 sm:col-span-3">
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="min-h-[40px] rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-50"
                                >
                                    {copy.dialogs.freezeSubmit}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setActiveAction(null)}
                                    className="min-h-[40px] rounded-xl border border-[var(--gms-border)] px-4 text-sm"
                                >
                                    {en.ui.common.cancel}
                                </button>
                            </div>
                        </form>
                    ) : null}

                    {activeAction === "unfreeze" ? (
                        <form
                            onSubmit={(e) => {
                                void handleUnfreeze(e);
                            }}
                            className="flex flex-wrap items-end gap-3 border-t border-[var(--gms-border)] pt-4"
                        >
                            <div>
                                <label className="mb-1 block text-sm font-medium">
                                    {copy.dialogs.unfreezeDateLabel}
                                </label>
                                <input
                                    type="date"
                                    value={unfreezeDate}
                                    onChange={(e) => setUnfreezeDate(e.target.value)}
                                    className={inputClass}
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={submitting}
                                className="min-h-[40px] rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-50"
                            >
                                {copy.dialogs.unfreezeSubmit}
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveAction(null)}
                                className="min-h-[40px] rounded-xl border border-[var(--gms-border)] px-4 text-sm"
                            >
                                {en.ui.common.cancel}
                            </button>
                        </form>
                    ) : null}
                </section>
            ) : null}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <section className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5">
                    <h2 className="text-base font-semibold">{copy.freezesHeading}</h2>
                    {(ms.freezes ?? []).length === 0 ? (
                        <p className="mt-3 text-sm text-[var(--gms-text-secondary)]">
                            {copy.emptyFreezes}
                        </p>
                    ) : (
                        <ul className="mt-3 divide-y divide-[var(--gms-border)] text-sm">
                            {(ms.freezes ?? []).map((f) => {
                                const start = (f.freezeStart ?? f.freeze_start ?? "").slice(0, 10);
                                const end = f.freezeEnd ?? f.freeze_end;
                                return (
                                    <li key={f.id} className="space-y-0.5 py-2.5">
                                        <p className="font-medium tabular-nums">
                                            {start} → {end ? end.slice(0, 10) : copy.ongoingFreeze}
                                        </p>
                                        {f.reason ? (
                                            <p className="text-xs text-[var(--gms-text-secondary)]">
                                                {f.reason}
                                            </p>
                                        ) : null}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>

                <section className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5">
                    <h2 className="text-base font-semibold">{copy.eventsHeading}</h2>
                    {(ms.events ?? []).length === 0 ? (
                        <p className="mt-3 text-sm text-[var(--gms-text-secondary)]">
                            {copy.emptyEvents}
                        </p>
                    ) : (
                        <ul className="mt-3 divide-y divide-[var(--gms-border)] text-sm">
                            {(ms.events ?? []).map((evt) => {
                                const type = evt.eventType ?? evt.event_type ?? "event";
                                const actor =
                                    evt.actorName ??
                                    evt.actor?.fullName ??
                                    evt.actor?.full_name ??
                                    en.ui.common.emptyValue;
                                const when = (evt.createdAt ?? evt.created_at ?? "").slice(0, 10);
                                return (
                                    <li key={evt.id} className="space-y-0.5 py-2.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-medium capitalize">
                                                {type.replaceAll("_", " ")}
                                            </span>
                                            <span className="text-xs tabular-nums text-[var(--gms-text-secondary)]">
                                                {when}
                                            </span>
                                        </div>
                                        <p className="text-xs text-[var(--gms-text-secondary)]">
                                            {actor}
                                            {evt.reason ? ` · ${evt.reason}` : ""}
                                        </p>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>
            </div>

            <ConfirmDialog
                open={cancelOpen}
                title={copy.dialogs.cancelTitle}
                description={copy.dialogs.cancelDescription}
                variant="destructive"
                requireReason
                reasonLabel={copy.dialogs.cancelReasonLabel}
                isLoading={submitting}
                onConfirm={(reason) => handleCancelConfirm(reason)}
                onCancel={() => setCancelOpen(false)}
            />
        </div>
    );
}