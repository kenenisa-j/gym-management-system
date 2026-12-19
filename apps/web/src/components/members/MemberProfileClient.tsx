"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import {
    ConfirmDialog,
    EmptyState,
    ErrorState,
    PageHeader,
    StatusBadge,
} from "@/components/ui";
import { useApiQuery } from "@/hooks/useApiQuery";
import { ApiClientError } from "@/lib/api/errors";
import { proxyFetch } from "@/lib/api/proxy-client";
import { formatPhoneDisplay, isValidPhoneNumber, normalizePhoneInput } from "@/lib/format/phone";
import { formatEtbString, type PreferredLanguage } from "@/lib/members/registration";
import type {
    AccountStatus,
    MemberBalanceResponse,
    MemberDetailResponse,
    MemberGender,
    MemberHistoryResponse,
    MemberManualStatus,
    MemberNoteResponse,
    MemberNotesResponse,
    MemberResponse,
} from "@/lib/members/types";
import { en } from "@/messages/en";

type ProfileTab =
    | "overview"
    | "membership"
    | "payments"
    | "attendance"
    | "workouts"
    | "measurements"
    | "notes";

export interface MemberProfileClientProps {
    memberId: string;
    canWrite: boolean;
    canPrivateNotes: boolean;
    canManageMemberships: boolean;
    canRecordPayments: boolean;
    canViewAttendance: boolean;
}

const DATE_FMT = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Addis_Ababa",
    day: "2-digit",
    month: "short",
    year: "numeric",
});

const DATETIME_FMT = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Addis_Ababa",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
});

function formatDate(value: string | null | undefined): string {
    if (!value) return en.ui.common.emptyValue;
    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? `${value}T12:00:00Z`
        : value;
    const parsed = new Date(normalized);
    return Number.isNaN(parsed.getTime())
        ? en.ui.common.emptyValue
        : DATE_FMT.format(parsed);
}

function formatDateTime(value: string | null | undefined): string {
    if (!value) return en.ui.common.emptyValue;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime())
        ? en.ui.common.emptyValue
        : DATETIME_FMT.format(parsed);
}

function toCentsBigInt(raw: string | undefined): bigint {
    if (!raw) return BigInt(0);
    const cleaned = raw.trim();
    const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
    if (!match) return BigInt(0);
    const sign = match[1] === "-" ? BigInt(-1) : BigInt(1);
    const whole = BigInt(match[2]) * BigInt(100);
    const frac = BigInt((match[3] ?? "").padEnd(2, "0"));
    return sign * (whole + frac);
}

function formatCentsBigInt(cents: bigint): string {
    const negative = cents < BigInt(0);
    const abs = negative ? -cents : cents;
    const whole = (abs / BigInt(100)).toString();
    const frac = (abs % BigInt(100)).toString().padStart(2, "0");
    return `${negative ? "-" : ""}${whole}.${frac}`;
}

function sumBalanceField(
    values: readonly string[],
): string {
    let total = BigInt(0);
    for (const val of values) {
        total += toCentsBigInt(val);
    }
    return formatCentsBigInt(total);
}

function getInitials(fullName: string): string {
    const parts = fullName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function MemberProfileClient({
    memberId,
    canWrite,
    canPrivateNotes,
    canManageMemberships,
    canRecordPayments,
    canViewAttendance,
}: MemberProfileClientProps) {
    const copy = en.members.profile;
    const [activeTab, setActiveTab] = useState<ProfileTab>("overview");
    const [bannerMessage, setBannerMessage] = useState<{
        tone: "positive" | "danger";
        text: string;
    } | null>(null);

    const memberQuery = useApiQuery<MemberDetailResponse>({
        path: `members/${memberId}`,
    });

    const historyQuery = useApiQuery<MemberHistoryResponse>({
        path: `members/${memberId}/history`,
        enabled:
            activeTab === "overview" ||
            activeTab === "membership" ||
            activeTab === "attendance",
    });

    const balanceQuery = useApiQuery<MemberBalanceResponse>({
        path: `members/${memberId}/balance`,
        enabled: canRecordPayments && (activeTab === "overview" || activeTab === "payments"),
    });

    const notesQuery = useApiQuery<MemberNotesResponse>({
        path: `members/${memberId}/notes`,
        enabled: activeTab === "notes",
    });

    const member = memberQuery.data?.member;

    const currentTrainerName = useMemo(() => {
        const assignments = historyQuery.data?.history.trainerAssignments ?? [];
        if (!member?.currentTrainer) return null;
        const match = assignments.find(
            (a) => a.trainerId === member.currentTrainer?.trainerId && !a.endDate,
        );
        return match?.trainerName ?? `Trainer #${member.currentTrainer.trainerId}`;
    }, [historyQuery.data, member]);

    // Edit profile state
    const [isEditing, setIsEditing] = useState(false);
    const [editSaving, setEditSaving] = useState(false);
    const [editForm, setEditForm] = useState({
        fullName: "",
        phone: "",
        email: "",
        preferredLanguage: "en" as PreferredLanguage,
        gender: "" as MemberGender | "",
        dateOfBirth: "",
        address: "",
        emergencyContactName: "",
        emergencyContactPhone: "",
    });
    const [editErrors, setEditErrors] = useState<Record<string, string>>({});

    function openEditForm() {
        if (!member) return;
        setEditForm({
            fullName: member.fullName,
            phone: member.phone,
            email: member.email ?? "",
            preferredLanguage: (member.preferredLanguage as PreferredLanguage) || "en",
            gender: member.gender ?? "",
            dateOfBirth: member.dateOfBirth ? member.dateOfBirth.slice(0, 10) : "",
            address: member.address ?? "",
            emergencyContactName: member.emergencyContactName ?? "",
            emergencyContactPhone: member.emergencyContactPhone ?? "",
        });
        setEditErrors({});
        setBannerMessage(null);
        setActiveTab("overview");
        setIsEditing(true);
    }

    async function handleSaveEdit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!member || editSaving) return;

        const errs: Record<string, string> = {};
        if (editForm.fullName.trim().length < 2) {
            errs.fullName = en.members.register.validation.fullNameRequired;
        }
        if (!isValidPhoneNumber(editForm.phone)) {
            errs.phone = en.members.register.validation.phoneInvalid;
        }
        if (
            editForm.emergencyContactPhone.trim() &&
            !isValidPhoneNumber(editForm.emergencyContactPhone)
        ) {
            errs.emergencyContactPhone =
                en.members.register.validation.emergencyPhoneInvalid;
        }
        if (Object.keys(errs).length > 0) {
            setEditErrors(errs);
            return;
        }

        const patch: Record<string, string | null> = {};
        if (editForm.fullName.trim() !== member.fullName) {
            patch.fullName = editForm.fullName.trim();
        }
        const normalizedPhone = normalizePhoneInput(editForm.phone);
        if (normalizedPhone !== member.phone) {
            patch.phone = normalizedPhone;
        }
        const nextEmail = editForm.email.trim() || null;
        if (nextEmail !== member.email) {
            patch.email = nextEmail;
        }
        if (editForm.preferredLanguage !== member.preferredLanguage) {
            patch.preferredLanguage = editForm.preferredLanguage;
        }
        const nextGender = editForm.gender || null;
        if (nextGender !== member.gender) {
            patch.gender = nextGender;
        }
        const currentDob = member.dateOfBirth ? member.dateOfBirth.slice(0, 10) : "";
        if (editForm.dateOfBirth.trim() !== currentDob) {
            patch.dateOfBirth = editForm.dateOfBirth.trim() || null;
        }
        const nextAddress = editForm.address.trim() || null;
        if (nextAddress !== member.address) {
            patch.address = nextAddress;
        }
        const nextEmergencyName = editForm.emergencyContactName.trim() || null;
        if (nextEmergencyName !== member.emergencyContactName) {
            patch.emergencyContactName = nextEmergencyName;
        }
        const nextEmergencyPhone = editForm.emergencyContactPhone.trim()
            ? normalizePhoneInput(editForm.emergencyContactPhone)
            : null;
        if (nextEmergencyPhone !== member.emergencyContactPhone) {
            patch.emergencyContactPhone = nextEmergencyPhone;
        }

        if (Object.keys(patch).length === 0) {
            setBannerMessage({ tone: "positive", text: copy.edit.noChanges });
            setIsEditing(false);
            return;
        }

        setEditSaving(true);
        setEditErrors({});
        try {
            await proxyFetch<MemberResponse>({
                path: `members/${memberId}`,
                method: "PATCH",
                body: patch,
            });
            setIsEditing(false);
            setBannerMessage({ tone: "positive", text: copy.edit.success });
            await memberQuery.refetch();
        } catch (caught) {
            const apiError =
                caught instanceof ApiClientError
                    ? caught
                    : new ApiClientError({
                        status: 500,
                        code: "UNKNOWN_ERROR",
                        message: en.auth.errors.UNKNOWN_ERROR,
                    });
            setEditErrors(apiError.fieldErrors);
            setBannerMessage({ tone: "danger", text: apiError.message });
        } finally {
            setEditSaving(false);
        }
    }

    // Status change state (BR-01: never offers "active" or "expired" as manual choices)
    const canChangeStatus = canWrite || canManageMemberships;
    const [statusPanelOpen, setStatusPanelOpen] = useState(false);
    const [nextManualStatus, setNextManualStatus] =
        useState<MemberManualStatus>("none");
    const [nextAccountStatus, setNextAccountStatus] =
        useState<AccountStatus>("active");
    const [statusConfirmOpen, setStatusConfirmOpen] = useState(false);
    const [statusSaving, setStatusSaving] = useState(false);

    function openStatusPanel() {
        if (!member) return;
        setNextManualStatus(member.manualStatus);
        setNextAccountStatus(member.accountStatus);
        setBannerMessage(null);
        setStatusPanelOpen(true);
    }

    async function handleConfirmStatus(reason?: string) {
        if (!member || statusSaving) return;
        setStatusSaving(true);
        try {
            await proxyFetch<MemberResponse>({
                path: `members/${memberId}/status`,
                method: "PATCH",
                body: {
                    manualStatus: nextManualStatus,
                    accountStatus: nextAccountStatus,
                    ...(nextManualStatus !== "none" && reason ? { reason } : {}),
                },
            });
            setStatusConfirmOpen(false);
            setStatusPanelOpen(false);
            setBannerMessage({
                tone: "positive",
                text: copy.statusDialog.updatedSuccess,
            });
            await memberQuery.refetch();
        } catch (caught) {
            const message =
                caught instanceof ApiClientError
                    ? caught.message
                    : en.auth.errors.UNKNOWN_ERROR;
            setStatusConfirmOpen(false);
            setBannerMessage({ tone: "danger", text: message });
        } finally {
            setStatusSaving(false);
        }
    }

    // Resend activation code
    const [sendingCode, setSendingCode] = useState(false);
    async function handleResendCode() {
        if (sendingCode) return;
        setSendingCode(true);
        setBannerMessage(null);
        try {
            await proxyFetch<null>({
                path: `members/${memberId}/activation-code`,
                method: "POST",
            });
            setBannerMessage({
                tone: "positive",
                text: copy.header.codeSentSuccess,
            });
        } catch (caught) {
            const message =
                caught instanceof ApiClientError
                    ? caught.message
                    : en.auth.errors.UNKNOWN_ERROR;
            setBannerMessage({ tone: "danger", text: message });
        } finally {
            setSendingCode(false);
        }
    }

    // Notes state
    const canAddNote = canWrite || canPrivateNotes;
    const [noteBody, setNoteBody] = useState("");
    const [noteIsPrivate, setNoteIsPrivate] = useState(canPrivateNotes);
    const [noteError, setNoteError] = useState<string | null>(null);
    const [noteSaving, setNoteSaving] = useState(false);

    async function handleAddNote(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (noteSaving) return;
        const trimmed = noteBody.trim();
        if (!trimmed) {
            setNoteError(copy.notes.bodyRequired);
            return;
        }
        setNoteSaving(true);
        setNoteError(null);
        try {
            await proxyFetch<MemberNoteResponse>({
                path: `members/${memberId}/notes`,
                method: "POST",
                body: {
                    body: trimmed,
                    isPrivate: canPrivateNotes ? noteIsPrivate : false,
                },
            });
            setNoteBody("");
            setBannerMessage({ tone: "positive", text: copy.notes.createdSuccess });
            await notesQuery.refetch();
        } catch (caught) {
            const message =
                caught instanceof ApiClientError
                    ? caught.message
                    : en.auth.errors.UNKNOWN_ERROR;
            setNoteError(message);
        } finally {
            setNoteSaving(false);
        }
    }

    const balanceSummary = useMemo(() => {
        const data = balanceQuery.data;
        if (!data) return null;
        return {
            collected: sumBalanceField(
                data.memberships.map((m) => m.balance.collected),
            ),
            awaitingVerification: data.total_awaiting_verification,
            outstanding: data.total_outstanding,
            notYetPaid: sumBalanceField(
                data.memberships.map((m) => m.balance.not_yet_paid),
            ),
            overpaid: sumBalanceField(
                data.memberships.map((m) => m.balance.overpaid),
            ),
        };
    }, [balanceQuery.data]);

    if (memberQuery.isLoading) {
        return (
            <div className="space-y-4">
                <div className="h-24 animate-pulse rounded-2xl bg-[var(--gms-bg-surface-hover)]" />
                <div className="h-64 animate-pulse rounded-2xl bg-[var(--gms-bg-surface-hover)]" />
            </div>
        );
    }

    if (memberQuery.errorMessage || !member) {
        return (
            <div className="space-y-4">
                <Link
                    href="/members"
                    className="inline-flex min-h-[38px] items-center rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3.5 text-sm font-medium text-[var(--gms-text-primary)] hover:bg-[var(--gms-bg-surface-hover)]"
                >
                    {copy.backToMembers}
                </Link>
                <ErrorState
                    message={memberQuery.errorMessage ?? en.auth.errors.NOT_FOUND}
                    onRetry={() => {
                        void memberQuery.refetch();
                    }}
                />
            </div>
        );
    }

    const showResendCode =
        canWrite && member.activatedAt === null && member.accountStatus === "active";

    const tabs: readonly { id: ProfileTab; label: string }[] = [
        { id: "overview", label: copy.tabs.overview },
        { id: "membership", label: copy.tabs.membership },
        { id: "payments", label: copy.tabs.payments },
        ...(canViewAttendance
            ? [{ id: "attendance" as const, label: copy.tabs.attendance }]
            : []),
        { id: "workouts", label: copy.tabs.workouts },
        { id: "measurements", label: copy.tabs.measurements },
        { id: "notes", label: copy.tabs.notes },
    ];

    const inputClass =
        "block h-10 w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm text-[var(--gms-text-primary)] focus:border-[var(--gms-brand-primary)] focus:outline-none";

    return (
        <div className="space-y-6">
            <PageHeader
                title={member.fullName}
                subtitle={`${member.membershipCode} · ${formatPhoneDisplay(member.phone)}`}
                breadcrumbs={[
                    { label: en.members.breadcrumbHome, href: "/" },
                    { label: en.members.list.title, href: "/members" },
                    { label: member.membershipCode },
                ]}
                actions={
                    <>
                        {showResendCode ? (
                            <button
                                type="button"
                                disabled={sendingCode}
                                onClick={() => {
                                    void handleResendCode();
                                }}
                                className="inline-flex min-h-[40px] items-center rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3.5 text-sm font-medium text-[var(--gms-text-primary)] transition hover:bg-[var(--gms-bg-surface-hover)] disabled:opacity-50"
                            >
                                {sendingCode
                                    ? copy.header.sendingCode
                                    : copy.header.resendCodeButton}
                            </button>
                        ) : null}
                        {canChangeStatus ? (
                            <button
                                type="button"
                                onClick={openStatusPanel}
                                className="inline-flex min-h-[40px] items-center rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3.5 text-sm font-medium text-[var(--gms-text-primary)] transition hover:bg-[var(--gms-bg-surface-hover)]"
                            >
                                {copy.header.changeStatusButton}
                            </button>
                        ) : null}
                        {canWrite ? (
                            <button
                                type="button"
                                onClick={openEditForm}
                                className="inline-flex min-h-[40px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--gms-brand-primary-hover)]"
                            >
                                {copy.header.editButton}
                            </button>
                        ) : null}
                    </>
                }
            />

            {bannerMessage ? (
                <div
                    role={bannerMessage.tone === "danger" ? "alert" : "status"}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-sm ${bannerMessage.tone === "positive"
                            ? "border-[var(--gms-status-positive)]/30 bg-[var(--gms-status-positive-bg)] text-[var(--gms-status-positive-text)]"
                            : "border-[var(--gms-status-danger)]/30 bg-[var(--gms-status-danger-bg)] text-[var(--gms-status-danger-text)]"
                        }`}
                >
                    <span>{bannerMessage.text}</span>
                    <button
                        type="button"
                        onClick={() => setBannerMessage(null)}
                        className="text-xs font-semibold underline"
                    >
                        {en.ui.common.clear}
                    </button>
                </div>
            ) : null}

            <section
                style={{ boxShadow: "var(--gms-shadow-card)" }}
                className="flex flex-col gap-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5 sm:flex-row sm:items-center sm:justify-between"
            >
                <div className="flex items-center gap-4">
                    <span
                        aria-hidden="true"
                        className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[var(--gms-brand-primary-soft)] text-lg font-semibold text-[var(--gms-brand-primary)]"
                    >
                        {getInitials(member.fullName)}
                    </span>
                    <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[var(--gms-brand-primary)]">
                                {member.membershipCode}
                            </span>
                            <StatusBadge
                                status={member.computedStatus ?? "none"}
                                label={
                                    member.computedStatus
                                        ? undefined
                                        : member.neverHadMembership
                                            ? en.members.list.noMembership
                                            : undefined
                                }
                            />
                            {member.accountStatus === "disabled" ? (
                                <StatusBadge status="disabled" />
                            ) : null}
                            <span className="rounded-full border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-2.5 py-0.5 text-xs text-[var(--gms-text-secondary)]">
                                {member.activatedAt
                                    ? en.members.list.activated
                                    : en.members.list.notActivated}
                            </span>
                        </div>
                        {member.manualStatus !== "none" && member.manualStatusReason ? (
                            <p className="text-xs text-[var(--gms-status-warning-text)]">
                                {copy.header.manualReasonLabel}: {member.manualStatusReason}
                            </p>
                        ) : null}
                    </div>
                </div>

                <dl className="grid grid-cols-2 gap-4 text-sm sm:text-right">
                    <div>
                        <dt className="text-xs text-[var(--gms-text-secondary)]">
                            {copy.header.expiryLabel}
                        </dt>
                        <dd className="font-medium tabular-nums text-[var(--gms-text-primary)]">
                            {formatDate(member.membershipEndDate)}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-xs text-[var(--gms-text-secondary)]">
                            {copy.header.trainerLabel}
                        </dt>
                        <dd className="font-medium text-[var(--gms-text-primary)]">
                            {currentTrainerName ?? copy.header.noTrainer}
                        </dd>
                    </div>
                </dl>
            </section>

            {statusPanelOpen && canChangeStatus ? (
                <section className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5">
                    <div>
                        <h2 className="text-base font-semibold text-[var(--gms-text-primary)]">
                            {copy.statusDialog.panelHeading}
                        </h2>
                        <p className="text-sm text-[var(--gms-text-secondary)]">
                            {copy.statusDialog.description}
                        </p>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                            <label
                                htmlFor="member-manual-status"
                                className="mb-1 block text-sm font-medium"
                            >
                                {copy.statusDialog.manualStatusLabel}
                            </label>
                            <select
                                id="member-manual-status"
                                value={nextManualStatus}
                                onChange={(event) =>
                                    setNextManualStatus(
                                        event.target.value as MemberManualStatus,
                                    )
                                }
                                className={inputClass}
                            >
                                <option value="none">{copy.statusDialog.optionNone}</option>
                                <option value="frozen">{copy.statusDialog.optionFrozen}</option>
                                <option value="suspended">
                                    {copy.statusDialog.optionSuspended}
                                </option>
                                <option value="inactive">
                                    {copy.statusDialog.optionInactive}
                                </option>
                            </select>
                        </div>

                        <div>
                            <label
                                htmlFor="member-account-status"
                                className="mb-1 block text-sm font-medium"
                            >
                                {copy.statusDialog.accountStatusLabel}
                            </label>
                            <select
                                id="member-account-status"
                                value={nextAccountStatus}
                                onChange={(event) =>
                                    setNextAccountStatus(event.target.value as AccountStatus)
                                }
                                className={inputClass}
                            >
                                <option value="active">
                                    {copy.statusDialog.accountActive}
                                </option>
                                <option value="disabled">
                                    {copy.statusDialog.accountDisabled}
                                </option>
                            </select>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            onClick={() => setStatusConfirmOpen(true)}
                            className="inline-flex min-h-[40px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--gms-brand-primary-hover)]"
                        >
                            {copy.statusDialog.applyButton}
                        </button>
                        <button
                            type="button"
                            onClick={() => setStatusPanelOpen(false)}
                            className="inline-flex min-h-[40px] items-center rounded-xl border border-[var(--gms-border)] px-4 text-sm font-medium hover:bg-[var(--gms-bg-surface-hover)]"
                        >
                            {en.ui.common.cancel}
                        </button>
                    </div>
                </section>
            ) : null}

            <nav
                aria-label="Member profile sections"
                className="flex gap-1 overflow-x-auto border-b border-[var(--gms-border)] pb-px"
            >
                {tabs.map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`min-h-[42px] shrink-0 border-b-2 px-4 text-sm font-medium transition ${activeTab === tab.id
                                ? "border-[var(--gms-brand-primary)] text-[var(--gms-brand-primary)]"
                                : "border-transparent text-[var(--gms-text-secondary)] hover:text-[var(--gms-text-primary)]"
                            }`}
                    >
                        {tab.label}
                    </button>
                ))}
            </nav>

            {activeTab === "overview" ? (
                <div className="space-y-6">
                    {canRecordPayments && balanceSummary ? (
                        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                            {(
                                [
                                    { label: copy.balance.collected, value: balanceSummary.collected },
                                    {
                                        label: copy.balance.awaitingVerification,
                                        value: balanceSummary.awaitingVerification,
                                    },
                                    { label: copy.balance.outstanding, value: balanceSummary.outstanding },
                                    { label: copy.balance.notYetPaid, value: balanceSummary.notYetPaid },
                                    { label: copy.balance.overpaid, value: balanceSummary.overpaid },
                                ] as const
                            ).map((item) => (
                                <div
                                    key={item.label}
                                    className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4"
                                >
                                    <p className="text-xs font-medium text-[var(--gms-text-secondary)]">
                                        {item.label}
                                    </p>
                                    <p className="mt-1 text-base font-semibold tabular-nums text-[var(--gms-text-primary)]">
                                        {formatEtbString(item.value)}
                                    </p>
                                </div>
                            ))}
                        </section>
                    ) : null}

                    {isEditing ? (
                        <form
                            onSubmit={(event) => {
                                void handleSaveEdit(event);
                            }}
                            className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5"
                        >
                            <h2 className="text-base font-semibold">{copy.edit.heading}</h2>
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        {en.members.register.fields.fullName}
                                    </label>
                                    <input
                                        type="text"
                                        value={editForm.fullName}
                                        onChange={(event) =>
                                            setEditForm((prev) => ({
                                                ...prev,
                                                fullName: event.target.value,
                                            }))
                                        }
                                        className={inputClass}
                                    />
                                    {editErrors.fullName ? (
                                        <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                            {editErrors.fullName}
                                        </p>
                                    ) : null}
                                </div>
                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        {en.members.register.fields.phone}
                                    </label>
                                    <input
                                        type="tel"
                                        value={editForm.phone}
                                        onChange={(event) =>
                                            setEditForm((prev) => ({
                                                ...prev,
                                                phone: event.target.value,
                                            }))
                                        }
                                        className={inputClass}
                                    />
                                    {editErrors.phone ? (
                                        <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                            {editErrors.phone}
                                        </p>
                                    ) : null}
                                </div>
                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        {en.members.register.fields.email}
                                    </label>
                                    <input
                                        type="email"
                                        value={editForm.email}
                                        onChange={(event) =>
                                            setEditForm((prev) => ({
                                                ...prev,
                                                email: event.target.value,
                                            }))
                                        }
                                        className={inputClass}
                                    />
                                </div>
                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        {en.members.register.fields.preferredLanguage}
                                    </label>
                                    <select
                                        value={editForm.preferredLanguage}
                                        onChange={(event) =>
                                            setEditForm((prev) => ({
                                                ...prev,
                                                preferredLanguage: event.target
                                                    .value as PreferredLanguage,
                                            }))
                                        }
                                        className={inputClass}
                                    >
                                        <option value="en">{en.members.register.fields.langEn}</option>
                                        <option value="am">{en.members.register.fields.langAm}</option>
                                        <option value="om">{en.members.register.fields.langOm}</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        {en.members.register.fields.gender}
                                    </label>
                                    <select
                                        value={editForm.gender}
                                        onChange={(event) =>
                                            setEditForm((prev) => ({
                                                ...prev,
                                                gender: event.target.value as MemberGender | "",
                                            }))
                                        }
                                        className={inputClass}
                                    >
                                        <option value="">
                                            {en.members.register.fields.genderPlaceholder}
                                        </option>
                                        <option value="male">
                                            {en.members.register.fields.genderMale}
                                        </option>
                                        <option value="female">
                                            {en.members.register.fields.genderFemale}
                                        </option>
                                        <option value="other">
                                            {en.members.register.fields.genderOther}
                                        </option>
                                    </select>
                                </div>
                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        {en.members.register.fields.dateOfBirth}
                                    </label>
                                    <input
                                        type="date"
                                        value={editForm.dateOfBirth}
                                        onChange={(event) =>
                                            setEditForm((prev) => ({
                                                ...prev,
                                                dateOfBirth: event.target.value,
                                            }))
                                        }
                                        className={inputClass}
                                    />
                                </div>
                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        {en.members.register.fields.address}
                                    </label>
                                    <input
                                        type="text"
                                        value={editForm.address}
                                        onChange={(event) =>
                                            setEditForm((prev) => ({
                                                ...prev,
                                                address: event.target.value,
                                            }))
                                        }
                                        className={inputClass}
                                    />
                                </div>
                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        {en.members.register.fields.emergencyContactName}
                                    </label>
                                    <input
                                        type="text"
                                        value={editForm.emergencyContactName}
                                        onChange={(event) =>
                                            setEditForm((prev) => ({
                                                ...prev,
                                                emergencyContactName: event.target.value,
                                            }))
                                        }
                                        className={inputClass}
                                    />
                                </div>
                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        {en.members.register.fields.emergencyContactPhone}
                                    </label>
                                    <input
                                        type="tel"
                                        value={editForm.emergencyContactPhone}
                                        onChange={(event) =>
                                            setEditForm((prev) => ({
                                                ...prev,
                                                emergencyContactPhone: event.target.value,
                                            }))
                                        }
                                        className={inputClass}
                                    />
                                    {editErrors.emergencyContactPhone ? (
                                        <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                            {editErrors.emergencyContactPhone}
                                        </p>
                                    ) : null}
                                </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="submit"
                                    disabled={editSaving}
                                    className="inline-flex min-h-[40px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--gms-brand-primary-hover)] disabled:opacity-50"
                                >
                                    {editSaving ? copy.edit.savingButton : copy.edit.saveButton}
                                </button>
                                <button
                                    type="button"
                                    disabled={editSaving}
                                    onClick={() => setIsEditing(false)}
                                    className="inline-flex min-h-[40px] items-center rounded-xl border border-[var(--gms-border)] px-4 text-sm font-medium hover:bg-[var(--gms-bg-surface-hover)]"
                                >
                                    {copy.edit.cancelButton}
                                </button>
                            </div>
                        </form>
                    ) : (
                        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                            <section className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5 lg:col-span-2">
                                <h2 className="text-base font-semibold">
                                    {copy.overview.personalHeading}
                                </h2>
                                <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                                    <div>
                                        <dt className="text-xs text-[var(--gms-text-secondary)]">
                                            {copy.overview.phone}
                                        </dt>
                                        <dd className="mt-0.5 tabular-nums">
                                            {formatPhoneDisplay(member.phone)}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-[var(--gms-text-secondary)]">
                                            {copy.overview.email}
                                        </dt>
                                        <dd className="mt-0.5">
                                            {member.email ?? en.ui.common.emptyValue}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-[var(--gms-text-secondary)]">
                                            {copy.overview.language}
                                        </dt>
                                        <dd className="mt-0.5 uppercase">
                                            {member.preferredLanguage}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-[var(--gms-text-secondary)]">
                                            {copy.overview.gender}
                                        </dt>
                                        <dd className="mt-0.5 capitalize">
                                            {member.gender ?? en.ui.common.emptyValue}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-[var(--gms-text-secondary)]">
                                            {copy.overview.dateOfBirth}
                                        </dt>
                                        <dd className="mt-0.5 tabular-nums">
                                            {formatDate(member.dateOfBirth)}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-[var(--gms-text-secondary)]">
                                            {copy.overview.registeredOn}
                                        </dt>
                                        <dd className="mt-0.5 tabular-nums">
                                            {formatDate(member.registeredOn)}
                                        </dd>
                                    </div>
                                    <div className="sm:col-span-2">
                                        <dt className="text-xs text-[var(--gms-text-secondary)]">
                                            {copy.overview.address}
                                        </dt>
                                        <dd className="mt-0.5">
                                            {member.address ?? en.ui.common.emptyValue}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-[var(--gms-text-secondary)]">
                                            {copy.overview.emergencyContact}
                                        </dt>
                                        <dd className="mt-0.5">
                                            {member.emergencyContactName ?? en.ui.common.emptyValue}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-[var(--gms-text-secondary)]">
                                            {copy.overview.emergencyPhone}
                                        </dt>
                                        <dd className="mt-0.5 tabular-nums">
                                            {formatPhoneDisplay(member.emergencyContactPhone)}
                                        </dd>
                                    </div>
                                </dl>
                            </section>

                            <section className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5">
                                <h2 className="text-base font-semibold">
                                    {copy.overview.attendanceHeading}
                                </h2>
                                <dl className="mt-4 space-y-3 text-sm">
                                    <div className="flex justify-between">
                                        <dt className="text-[var(--gms-text-secondary)]">
                                            {copy.overview.totalVisits}
                                        </dt>
                                        <dd className="font-semibold tabular-nums">
                                            {member.attendanceStats?.totalVisits ?? 0}
                                        </dd>
                                    </div>
                                    <div className="flex justify-between">
                                        <dt className="text-[var(--gms-text-secondary)]">
                                            {copy.overview.visitsThisWeek}
                                        </dt>
                                        <dd className="font-semibold tabular-nums">
                                            {member.attendanceStats?.visitsThisWeek ?? 0}
                                        </dd>
                                    </div>
                                    <div className="flex justify-between">
                                        <dt className="text-[var(--gms-text-secondary)]">
                                            {copy.overview.visitsThisMonth}
                                        </dt>
                                        <dd className="font-semibold tabular-nums">
                                            {member.attendanceStats?.visitsThisMonth ?? 0}
                                        </dd>
                                    </div>
                                    <div className="flex justify-between">
                                        <dt className="text-[var(--gms-text-secondary)]">
                                            {copy.overview.avgPerWeek}
                                        </dt>
                                        <dd className="font-semibold tabular-nums">
                                            {member.attendanceStats?.avgVisitsPerWeek ?? 0}
                                        </dd>
                                    </div>
                                    <div className="flex justify-between">
                                        <dt className="text-[var(--gms-text-secondary)]">
                                            {copy.overview.lastVisit}
                                        </dt>
                                        <dd className="tabular-nums">
                                            {formatDateTime(member.attendanceStats?.lastVisit)}
                                        </dd>
                                    </div>
                                </dl>
                            </section>
                        </div>
                    )}
                </div>
            ) : null}

            {activeTab === "membership" ? (
                <div className="space-y-4">
                    <div className="rounded-xl border border-[var(--gms-status-info)]/30 bg-[var(--gms-status-info-bg)] p-4 text-sm text-[var(--gms-status-info-text)]">
                        <p className="font-semibold">{copy.comingLater.membershipTitle}</p>
                        <p className="mt-0.5">{copy.comingLater.membershipDescription}</p>
                    </div>
                    <section className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5">
                        <h2 className="text-base font-semibold">
                            {copy.history.membershipsHeading}
                        </h2>
                        {(historyQuery.data?.history.memberships ?? []).length === 0 ? (
                            <p className="mt-3 text-sm text-[var(--gms-text-secondary)]">
                                {copy.history.emptyMemberships}
                            </p>
                        ) : (
                            <ul className="mt-3 divide-y divide-[var(--gms-border)] text-sm">
                                {(historyQuery.data?.history.memberships ?? []).map((ms) => (
                                    <li
                                        key={ms.id}
                                        className="flex flex-wrap items-center justify-between gap-2 py-3"
                                    >
                                        <div>
                                            <p className="font-medium">{ms.plan_name}</p>
                                            <p className="text-xs tabular-nums text-[var(--gms-text-secondary)]">
                                                {formatDate(ms.start_date)} – {formatDate(ms.end_date)}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <span className="tabular-nums font-medium">
                                                {formatEtbString(ms.price_charged)}
                                            </span>
                                            {ms.cancelled_at ? (
                                                <StatusBadge status="cancelled" />
                                            ) : null}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
            ) : null}

            {activeTab === "payments" ? (
                <div className="space-y-4">
                    <div className="rounded-xl border border-[var(--gms-status-info)]/30 bg-[var(--gms-status-info-bg)] p-4 text-sm text-[var(--gms-status-info-text)]">
                        <p className="font-semibold">{copy.comingLater.paymentsTitle}</p>
                        <p className="mt-0.5">{copy.comingLater.paymentsDescription}</p>
                    </div>
                    {canRecordPayments && balanceQuery.data ? (
                        <section className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5">
                            <h2 className="text-base font-semibold">
                                {copy.balance.perMembershipHeading}
                            </h2>
                            {balanceQuery.data.memberships.length === 0 ? (
                                <p className="mt-3 text-sm text-[var(--gms-text-secondary)]">
                                    {copy.balance.empty}
                                </p>
                            ) : (
                                <div className="mt-3 overflow-x-auto">
                                    <table className="min-w-full divide-y divide-[var(--gms-border)] text-sm">
                                        <thead className="bg-[var(--gms-bg-surface-muted)]">
                                            <tr>
                                                <th className="px-3 py-2 text-left text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                                    {copy.balance.planColumn}
                                                </th>
                                                <th className="px-3 py-2 text-left text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                                    {copy.balance.periodColumn}
                                                </th>
                                                <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                                    {copy.balance.priceColumn}
                                                </th>
                                                <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                                    {copy.balance.collected}
                                                </th>
                                                <th className="px-3 py-2 text-right text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                                    {copy.balance.outstanding}
                                                </th>
                                                <th className="px-3 py-2 text-left text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                                    {copy.balance.statusColumn}
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[var(--gms-border)]">
                                            {balanceQuery.data.memberships.map((ms) => (
                                                <tr key={ms.id}>
                                                    <td className="px-3 py-2.5 font-medium">
                                                        {ms.plan_name}
                                                    </td>
                                                    <td className="px-3 py-2.5 tabular-nums text-[var(--gms-text-secondary)]">
                                                        {ms.start_date} – {ms.end_date}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                                        {formatEtbString(ms.balance.price_charged)}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-right tabular-nums">
                                                        {formatEtbString(ms.balance.collected)}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-right font-medium tabular-nums">
                                                        {formatEtbString(ms.balance.outstanding)}
                                                    </td>
                                                    <td className="px-3 py-2.5">
                                                        <StatusBadge status={ms.status} />
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </section>
                    ) : null}
                </div>
            ) : null}

            {activeTab === "attendance" ? (
                <div className="space-y-4">
                    <div className="rounded-xl border border-[var(--gms-status-info)]/30 bg-[var(--gms-status-info-bg)] p-4 text-sm text-[var(--gms-status-info-text)]">
                        <p className="font-semibold">{copy.comingLater.attendanceTitle}</p>
                        <p className="mt-0.5">{copy.comingLater.attendanceDescription}</p>
                    </div>
                    <section className="rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5">
                        <h2 className="text-base font-semibold">
                            {copy.history.attendanceHeading}
                        </h2>
                        {(historyQuery.data?.history.recentAttendance ?? []).length ===
                            0 ? (
                            <p className="mt-3 text-sm text-[var(--gms-text-secondary)]">
                                {copy.history.emptyAttendance}
                            </p>
                        ) : (
                            <ul className="mt-3 divide-y divide-[var(--gms-border)] text-sm">
                                {(historyQuery.data?.history.recentAttendance ?? []).map(
                                    (att) => (
                                        <li
                                            key={att.id}
                                            className="flex flex-wrap items-center justify-between gap-2 py-3"
                                        >
                                            <div>
                                                <p className="font-medium tabular-nums">
                                                    {formatDate(att.local_date)}
                                                </p>
                                                <p className="text-xs tabular-nums text-[var(--gms-text-secondary)]">
                                                    {formatDateTime(att.checked_in_at)} →{" "}
                                                    {att.checked_out_at
                                                        ? formatDateTime(att.checked_out_at)
                                                        : copy.history.openVisit}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <span className="rounded-md bg-[var(--gms-bg-surface-muted)] px-2 py-0.5 text-xs uppercase text-[var(--gms-text-secondary)]">
                                                    {att.check_in_method}
                                                </span>
                                                {att.auto_closed ? (
                                                    <StatusBadge
                                                        status="neutral"
                                                        label={copy.history.autoClosedBadge}
                                                        tone="warning"
                                                    />
                                                ) : null}
                                            </div>
                                        </li>
                                    ),
                                )}
                            </ul>
                        )}
                    </section>
                </div>
            ) : null}

            {activeTab === "workouts" ? (
                <EmptyState
                    title={copy.comingLater.workoutsTitle}
                    description={copy.comingLater.workoutsDescription}
                />
            ) : null}

            {activeTab === "measurements" ? (
                <EmptyState
                    title={copy.comingLater.measurementsTitle}
                    description={copy.comingLater.measurementsDescription}
                />
            ) : null}

            {activeTab === "notes" ? (
                <div className="space-y-5">
                    {canAddNote ? (
                        <form
                            onSubmit={(event) => {
                                void handleAddNote(event);
                            }}
                            className="space-y-3 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5"
                        >
                            <h2 className="text-base font-semibold">
                                {copy.notes.addHeading}
                            </h2>
                            <textarea
                                rows={3}
                                value={noteBody}
                                onChange={(event) => {
                                    setNoteBody(event.target.value);
                                    if (noteError) setNoteError(null);
                                }}
                                placeholder={copy.notes.bodyPlaceholder}
                                className="block w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-3 py-2 text-sm text-[var(--gms-text-primary)] placeholder:text-[var(--gms-text-muted)] focus:border-[var(--gms-brand-primary)] focus:bg-[var(--gms-bg-surface)] focus:outline-none"
                            />
                            {noteError ? (
                                <p
                                    role="alert"
                                    className="text-xs font-medium text-[var(--gms-status-danger-text)]"
                                >
                                    {noteError}
                                </p>
                            ) : null}
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                {canPrivateNotes ? (
                                    <label className="inline-flex items-center gap-2 text-sm text-[var(--gms-text-secondary)]">
                                        <input
                                            type="checkbox"
                                            checked={noteIsPrivate}
                                            onChange={(event) =>
                                                setNoteIsPrivate(event.target.checked)
                                            }
                                            className="h-4 w-4 rounded border-[var(--gms-border-strong)]"
                                        />
                                        <span>{copy.notes.privateLabel}</span>
                                    </label>
                                ) : (
                                    <p className="text-xs text-[var(--gms-text-secondary)]">
                                        {copy.notes.publicOnlyHint}
                                    </p>
                                )}
                                <button
                                    type="submit"
                                    disabled={noteSaving}
                                    className="inline-flex min-h-[40px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--gms-brand-primary-hover)] disabled:opacity-50"
                                >
                                    {noteSaving ? copy.notes.savingButton : copy.notes.submitButton}
                                </button>
                            </div>
                        </form>
                    ) : null}

                    <section className="space-y-3 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5">
                        <h2 className="text-base font-semibold">{copy.notes.heading}</h2>
                        {notesQuery.isLoading ? (
                            <div className="h-20 animate-pulse rounded-xl bg-[var(--gms-bg-surface-hover)]" />
                        ) : notesQuery.errorMessage ? (
                            <ErrorState
                                message={notesQuery.errorMessage}
                                onRetry={() => {
                                    void notesQuery.refetch();
                                }}
                                compact
                            />
                        ) : (notesQuery.data?.notes ?? []).length === 0 ? (
                            <EmptyState
                                title={copy.notes.emptyTitle}
                                description={copy.notes.emptyDescription}
                                compact
                            />
                        ) : (
                            <ul className="divide-y divide-[var(--gms-border)]">
                                {(notesQuery.data?.notes ?? []).map((note) => (
                                    <li key={note.id} className="space-y-1.5 py-3.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                                <span className="text-sm font-medium text-[var(--gms-text-primary)]">
                                                    {note.author.fullName}
                                                </span>
                                                <StatusBadge
                                                    status={note.isPrivate ? "warning" : "neutral"}
                                                    label={
                                                        note.isPrivate
                                                            ? copy.notes.privateBadge
                                                            : copy.notes.publicBadge
                                                    }
                                                    tone={note.isPrivate ? "warning" : "neutral"}
                                                />
                                            </div>
                                            <span className="text-xs tabular-nums text-[var(--gms-text-secondary)]">
                                                {formatDateTime(note.createdAt)}
                                            </span>
                                        </div>
                                        <p className="whitespace-pre-wrap text-sm text-[var(--gms-text-primary)]">
                                            {note.body}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
            ) : null}

            <ConfirmDialog
                open={statusConfirmOpen}
                title={copy.statusDialog.confirmTitle}
                description={copy.statusDialog.confirmDescription}
                variant={
                    nextManualStatus !== "none" || nextAccountStatus === "disabled"
                        ? "destructive"
                        : "default"
                }
                requireReason={nextManualStatus !== "none"}
                reasonLabel={copy.statusDialog.reasonLabel}
                reasonPlaceholder={copy.statusDialog.reasonPlaceholder}
                isLoading={statusSaving}
                onConfirm={(reason) => handleConfirmStatus(reason)}
                onCancel={() => setStatusConfirmOpen(false)}
            />
        </div>
    );
}