"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { PageHeader, StatusBadge } from "@/components/ui";
import { useApiQuery } from "@/hooks/useApiQuery";
import { ApiClientError } from "@/lib/api/errors";
import {
    generateIdempotencyKey,
    proxyFetch,
} from "@/lib/api/proxy-client";
import { formatPhoneDisplay, normalizePhoneInput } from "@/lib/format/phone";
import {
    buildCreateMemberPayload,
    formatEtbString,
    getAddisTodayIso,
    normalizePositiveMoneyString,
    validateFirstPayment,
    validateMemberDetails,
    type MemberDetailsDraft,
    type PaymentMethodChoice,
    type PreferredLanguage,
} from "@/lib/members/registration";
import type {
    MemberGender,
    MemberResponse,
    MemberSummary,
    PaginatedMembersData,
} from "@/lib/members/types";
import { en } from "@/messages/en";

export interface MemberRegistrationWizardProps {
    canManageMemberships: boolean;
    canManageTrainers: boolean;
    canRecordPayments: boolean;
    canVerifyPayments: boolean;
}

interface PlanOption {
    id: string;
    name: string;
    durationDays: number;
    price: string;
    isActive: boolean;
}

interface TrainerOption {
    id: string;
    fullName?: string;
    specialization?: string | null;
    user?: { fullName?: string };
}

interface PlansListResponse {
    items: PlanOption[];
}

interface TrainersListResponse {
    items: TrainerOption[];
}

interface CreatedMembership {
    id: string;
    planName?: string;
    endDate?: string;
}

interface CreatedPayment {
    id: string;
    receiptNo?: string | null;
    status?: string;
}

interface StepSummaryResult {
    member: MemberSummary;
    membershipEndDate: string | null;
    receiptNo: string | null;
    paymentStatus: string | null;
    trainerAssigned: boolean;
    warnings: string[];
}

function getTrainerDisplayName(trainer: TrainerOption): string {
    const name = trainer.fullName ?? trainer.user?.fullName ?? `Trainer #${trainer.id}`;
    return trainer.specialization ? `${name} (${trainer.specialization})` : name;
}

function createInitialDraft(): MemberDetailsDraft {
    return {
        fullName: "",
        phone: "",
        email: "",
        preferredLanguage: "en",
        gender: "",
        dateOfBirth: "",
        address: "",
        emergencyContactName: "",
        emergencyContactPhone: "",
        registeredOn: getAddisTodayIso(),
    };
}

export function MemberRegistrationWizard({
    canManageMemberships,
    canManageTrainers,
    canRecordPayments,
    canVerifyPayments,
}: MemberRegistrationWizardProps) {
    const copy = en.members.register;
    const todayIso = useMemo(() => getAddisTodayIso(), []);

    const [step, setStep] = useState<1 | 2 | 3>(1);
    const [draft, setDraft] = useState<MemberDetailsDraft>(createInitialDraft);
    const [selectedPlanId, setSelectedPlanId] = useState("");
    const [membershipStartDate, setMembershipStartDate] = useState(todayIso);
    const [selectedTrainerId, setSelectedTrainerId] = useState("");
    const [paymentMethod, setPaymentMethod] =
        useState<PaymentMethodChoice>("none");
    const [paymentAmount, setPaymentAmount] = useState("");
    const [paymentNote, setPaymentNote] = useState("");

    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    const [formError, setFormError] = useState<string | null>(null);
    const [existingConflictMember, setExistingConflictMember] =
        useState<MemberSummary | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [result, setResult] = useState<StepSummaryResult | null>(null);

    const inFlightRef = useRef(false);
    const memberIdempotencyKeyRef = useRef<string>(generateIdempotencyKey());
    const paymentIdempotencyKeyRef = useRef<string>(generateIdempotencyKey());

    const plansQuery = useApiQuery<PlansListResponse>({
        path: "plans",
        query: { limit: 100, isActive: true },
        enabled: canManageMemberships && step >= 2,
    });

    const trainersQuery = useApiQuery<TrainersListResponse>({
        path: "trainers",
        query: { limit: 100, isActive: true },
        enabled: canManageTrainers && step >= 2,
    });

    const selectedPlan = useMemo(
        () =>
            plansQuery.data?.items.find((plan) => plan.id === selectedPlanId) ?? null,
        [plansQuery.data, selectedPlanId],
    );

    function updateField<K extends keyof MemberDetailsDraft>(
        key: K,
        value: MemberDetailsDraft[K],
    ) {
        setDraft((prev) => ({ ...prev, [key]: value }));
        if (fieldErrors[key]) {
            setFieldErrors((prev) => {
                const next = { ...prev };
                delete next[key];
                return next;
            });
        }
        if (key === "phone") {
            setExistingConflictMember(null);
        }
        setFormError(null);
    }

    function handleNextFromStep1() {
        const errors = validateMemberDetails(draft, todayIso);
        if (Object.keys(errors).length > 0) {
            setFieldErrors(errors);
            return;
        }
        setFieldErrors({});
        setFormError(null);
        setStep(2);
    }

    function handleNextFromStep2() {
        if (selectedPlan && !paymentAmount.trim()) {
            setPaymentAmount(String(selectedPlan.price));
        }
        setFormError(null);
        setStep(3);
    }

    function handleResetForAnother() {
        setDraft(createInitialDraft());
        setSelectedPlanId("");
        setMembershipStartDate(getAddisTodayIso());
        setSelectedTrainerId("");
        setPaymentMethod("none");
        setPaymentAmount("");
        setPaymentNote("");
        setFieldErrors({});
        setFormError(null);
        setExistingConflictMember(null);
        setResult(null);
        setStep(1);
        memberIdempotencyKeyRef.current = generateIdempotencyKey();
        paymentIdempotencyKeyRef.current = generateIdempotencyKey();
    }

    async function lookupDuplicateByPhone(normalizedPhone: string) {
        try {
            const lookup = await proxyFetch<PaginatedMembersData>({
                path: "members",
                method: "GET",
                query: { search: normalizedPhone, limit: 5 },
                idempotency: false,
            });
            const exact =
                lookup.data.items.find(
                    (item) => normalizePhoneInput(item.phone) === normalizedPhone,
                ) ?? lookup.data.items[0];
            if (exact) {
                setExistingConflictMember(exact);
            }
        } catch {
            // Conflict message is still displayed even if the follow-up lookup fails.
        }
    }

    async function handleSubmit() {
        if (inFlightRef.current) {
            return;
        }

        const detailErrors = validateMemberDetails(draft, todayIso);
        if (Object.keys(detailErrors).length > 0) {
            setFieldErrors(detailErrors);
            setStep(1);
            return;
        }

        if (canRecordPayments && paymentMethod === "cash") {
            const paymentErrors = validateFirstPayment({
                method: paymentMethod,
                amount: paymentAmount,
            });
            if (Object.keys(paymentErrors).length > 0) {
                setFieldErrors(paymentErrors);
                setStep(3);
                return;
            }
        }

        inFlightRef.current = true;
        setIsSubmitting(true);
        setFormError(null);
        setExistingConflictMember(null);
        setFieldErrors({});

        const payload = buildCreateMemberPayload(draft);
        let createdMember: MemberSummary;

        try {
            const memberRes = await proxyFetch<MemberResponse>({
                path: "members",
                method: "POST",
                body: payload,
                idempotency: memberIdempotencyKeyRef.current,
            });
            createdMember = memberRes.data.member;
        } catch (caught) {
            const apiError =
                caught instanceof ApiClientError
                    ? caught
                    : new ApiClientError({
                        status: 500,
                        code: "UNKNOWN_ERROR",
                        message: en.auth.errors.UNKNOWN_ERROR,
                    });

            setFormError(apiError.message);
            if (Object.keys(apiError.fieldErrors).length > 0) {
                setFieldErrors(apiError.fieldErrors);
                setStep(1);
            }
            if (apiError.status === 409) {
                await lookupDuplicateByPhone(payload.phone);
                setStep(1);
            }
            inFlightRef.current = false;
            setIsSubmitting(false);
            return;
        }

        const warnings: string[] = [];
        let membershipId: string | undefined;
        let membershipEndDate: string | null = createdMember.membershipEndDate;
        let trainerAssigned = false;
        let receiptNo: string | null = null;
        let paymentStatus: string | null = null;

        if (canManageMemberships && selectedPlanId) {
            try {
                const msRes = await proxyFetch<{ membership: CreatedMembership }>({
                    path: "memberships",
                    method: "POST",
                    body: {
                        memberId: createdMember.id,
                        planId: selectedPlanId,
                        startDate: membershipStartDate || undefined,
                    },
                });
                membershipId = msRes.data.membership.id;
                membershipEndDate = msRes.data.membership.endDate ?? membershipEndDate;
            } catch (caught) {
                const message =
                    caught instanceof ApiClientError
                        ? caught.message
                        : en.auth.errors.UNKNOWN_ERROR;
                warnings.push(`${copy.success.failedStepPlan} ${message}`);
            }
        }

        if (canManageTrainers && selectedTrainerId) {
            try {
                await proxyFetch<{ assignment: { id: string } }>({
                    path: "trainers/assignments",
                    method: "POST",
                    body: {
                        memberId: createdMember.id,
                        trainerId: selectedTrainerId,
                        startDate: draft.registeredOn || undefined,
                    },
                });
                trainerAssigned = true;
            } catch (caught) {
                const message =
                    caught instanceof ApiClientError
                        ? caught.message
                        : en.auth.errors.UNKNOWN_ERROR;
                warnings.push(`${copy.success.failedStepTrainer} ${message}`);
            }
        }

        if (canRecordPayments && paymentMethod === "cash") {
            const normalizedAmount = normalizePositiveMoneyString(paymentAmount);
            if (normalizedAmount) {
                try {
                    const paymentRes = await proxyFetch<{ payment: CreatedPayment }>({
                        path: "payments",
                        method: "POST",
                        body: {
                            memberId: createdMember.id,
                            ...(membershipId ? { membershipId } : {}),
                            paymentType: membershipId ? "membership" : "other",
                            method: "cash",
                            amount: normalizedAmount,
                            ...(paymentNote.trim() ? { note: paymentNote.trim() } : {}),
                            ...(canVerifyPayments ? { verifyImmediately: true } : {}),
                        },
                        idempotency: paymentIdempotencyKeyRef.current,
                    });
                    receiptNo = paymentRes.data.payment.receiptNo ?? null;
                    paymentStatus = paymentRes.data.payment.status ?? null;
                } catch (caught) {
                    const message =
                        caught instanceof ApiClientError
                            ? caught.message
                            : en.auth.errors.UNKNOWN_ERROR;
                    warnings.push(`${copy.success.failedStepPayment} ${message}`);
                }
            }
        }

        setResult({
            member: createdMember,
            membershipEndDate,
            receiptNo,
            paymentStatus,
            trainerAssigned,
            warnings,
        });
        inFlightRef.current = false;
        setIsSubmitting(false);
    }

    if (result) {
        return (
            <div className="space-y-6">
                <PageHeader
                    title={copy.success.title}
                    subtitle={copy.success.subtitle}
                    breadcrumbs={[
                        { label: en.members.breadcrumbHome, href: "/" },
                        { label: en.members.list.title, href: "/members" },
                        { label: copy.title },
                    ]}
                />

                <section
                    style={{ boxShadow: "var(--gms-shadow-card)" }}
                    className="space-y-5 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-6 sm:p-8"
                >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <p className="font-mono text-sm font-semibold text-[var(--gms-brand-primary)]">
                                {result.member.membershipCode}
                            </p>
                            <h2 className="mt-1 text-xl font-semibold text-[var(--gms-text-primary)]">
                                {result.member.fullName}
                            </h2>
                        </div>
                        <StatusBadge
                            status={result.member.computedStatus ?? "active"}
                            tone={result.warnings.length > 0 ? "warning" : "positive"}
                        />
                    </div>

                    {result.warnings.length > 0 ? (
                        <div
                            role="alert"
                            className="rounded-xl border border-[var(--gms-status-warning)]/30 bg-[var(--gms-status-warning-bg)] p-4 text-sm text-[var(--gms-status-warning-text)]"
                        >
                            <p className="font-semibold">{copy.success.partialWarningTitle}</p>
                            <ul className="mt-1.5 list-inside list-disc space-y-1">
                                {result.warnings.map((warning, idx) => (
                                    <li key={idx}>{warning}</li>
                                ))}
                            </ul>
                        </div>
                    ) : null}

                    <dl className="grid grid-cols-1 gap-4 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] p-4 sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                            <dt className="text-xs font-medium text-[var(--gms-text-secondary)]">
                                {copy.success.codeLabel}
                            </dt>
                            <dd className="mt-1 font-mono text-sm font-semibold text-[var(--gms-text-primary)]">
                                {result.member.membershipCode}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-xs font-medium text-[var(--gms-text-secondary)]">
                                {copy.success.phoneLabel}
                            </dt>
                            <dd className="mt-1 text-sm tabular-nums text-[var(--gms-text-primary)]">
                                {formatPhoneDisplay(result.member.phone)}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-xs font-medium text-[var(--gms-text-secondary)]">
                                {copy.success.expiryLabel}
                            </dt>
                            <dd className="mt-1 text-sm tabular-nums text-[var(--gms-text-primary)]">
                                {result.membershipEndDate
                                    ? result.membershipEndDate.slice(0, 10)
                                    : copy.success.noMembershipValue}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-xs font-medium text-[var(--gms-text-secondary)]">
                                {copy.success.receiptLabel}
                            </dt>
                            <dd className="mt-1 font-mono text-sm text-[var(--gms-text-primary)]">
                                {result.receiptNo ?? copy.success.noReceiptValue}
                            </dd>
                        </div>
                        {result.paymentStatus ? (
                            <div>
                                <dt className="text-xs font-medium text-[var(--gms-text-secondary)]">
                                    {copy.success.paymentStatusLabel}
                                </dt>
                                <dd className="mt-1">
                                    <StatusBadge status={result.paymentStatus} />
                                </dd>
                            </div>
                        ) : null}
                        {result.trainerAssigned ? (
                            <div>
                                <dt className="text-xs font-medium text-[var(--gms-text-secondary)]">
                                    {copy.success.trainerAssignedLabel}
                                </dt>
                                <dd className="mt-1 text-sm font-medium text-[var(--gms-text-primary)]">
                                    {copy.success.trainerAssignedValue}
                                </dd>
                            </div>
                        ) : null}
                    </dl>

                    <div className="flex flex-wrap items-center gap-3">
                        <Link
                            href={`/members/${result.member.id}`}
                            className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--gms-brand-primary-hover)]"
                        >
                            {copy.success.viewProfile}
                        </Link>
                        <button
                            type="button"
                            onClick={handleResetForAnother}
                            className="inline-flex min-h-[42px] items-center rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-4 py-2 text-sm font-medium text-[var(--gms-text-primary)] transition hover:bg-[var(--gms-bg-surface-hover)]"
                        >
                            {copy.success.registerAnother}
                        </button>
                        <Link
                            href="/members"
                            className="inline-flex min-h-[42px] items-center rounded-xl px-3 py-2 text-sm font-medium text-[var(--gms-text-secondary)] transition hover:text-[var(--gms-text-primary)]"
                        >
                            {copy.success.backToList}
                        </Link>
                    </div>
                </section>
            </div>
        );
    }

    const inputClass = (hasError?: boolean) =>
        `block h-11 w-full rounded-xl border bg-[var(--gms-bg-surface)] px-3.5 text-sm text-[var(--gms-text-primary)] placeholder:text-[var(--gms-text-muted)] focus:outline-2 focus:outline-offset-0 focus:outline-[var(--gms-focus-ring)] ${hasError
            ? "border-[var(--gms-status-danger)]"
            : "border-[var(--gms-border)] focus:border-[var(--gms-brand-primary)]"
        }`;

    return (
        <div className="space-y-6">
            <PageHeader
                title={copy.title}
                subtitle={copy.subtitle}
                breadcrumbs={[
                    { label: en.members.breadcrumbHome, href: "/" },
                    { label: en.members.list.title, href: "/members" },
                    { label: copy.title },
                ]}
                actions={
                    <Link
                        href="/members"
                        className="inline-flex min-h-[40px] items-center rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-4 py-2 text-sm font-medium text-[var(--gms-text-primary)] transition hover:bg-[var(--gms-bg-surface-hover)]"
                    >
                        {copy.backToMembers}
                    </Link>
                }
            />

            <nav aria-label="Registration steps" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(
                    [
                        { id: 1, label: copy.steps.details },
                        { id: 2, label: copy.steps.planAndTrainer },
                        { id: 3, label: copy.steps.payment },
                    ] as const
                ).map((item) => {
                    const isCurrent = step === item.id;
                    const isDone = step > item.id;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            disabled={isSubmitting || item.id > step}
                            onClick={() => {
                                if (item.id < step) {
                                    setStep(item.id);
                                }
                            }}
                            className={`min-h-[44px] rounded-xl border px-4 py-2.5 text-left text-sm font-medium transition ${isCurrent
                                    ? "border-[var(--gms-brand-primary)] bg-[var(--gms-brand-primary-soft)] text-[var(--gms-brand-primary)]"
                                    : isDone
                                        ? "border-[var(--gms-border)] bg-[var(--gms-bg-surface)] text-[var(--gms-text-primary)] hover:bg-[var(--gms-bg-surface-hover)]"
                                        : "cursor-default border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] text-[var(--gms-text-muted)]"
                                }`}
                        >
                            {item.label}
                        </button>
                    );
                })}
            </nav>

            <section
                style={{ boxShadow: "var(--gms-shadow-card)" }}
                className="space-y-6 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5 sm:p-7"
            >
                {formError ? (
                    <div
                        role="alert"
                        className="rounded-xl border border-[var(--gms-status-danger)]/30 bg-[var(--gms-status-danger-bg)] p-4 text-sm text-[var(--gms-status-danger-text)]"
                    >
                        <p className="font-medium">{formError}</p>
                        {existingConflictMember ? (
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                                <span>
                                    {copy.duplicatePhone.title}:{" "}
                                    <strong>
                                        {existingConflictMember.fullName} (
                                        {existingConflictMember.membershipCode})
                                    </strong>
                                </span>
                                <Link
                                    href={`/members/${existingConflictMember.id}`}
                                    className="font-semibold underline underline-offset-2 hover:opacity-80"
                                >
                                    {copy.duplicatePhone.viewExisting}
                                </Link>
                            </div>
                        ) : null}
                    </div>
                ) : null}

                {step === 1 ? (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                            <label
                                htmlFor="member-full-name"
                                className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                            >
                                {copy.fields.fullName} *
                            </label>
                            <input
                                id="member-full-name"
                                type="text"
                                value={draft.fullName}
                                onChange={(event) => updateField("fullName", event.target.value)}
                                placeholder={copy.fields.fullNamePlaceholder}
                                className={inputClass(Boolean(fieldErrors.fullName))}
                            />
                            {fieldErrors.fullName ? (
                                <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                    {fieldErrors.fullName}
                                </p>
                            ) : null}
                        </div>

                        <div>
                            <label
                                htmlFor="member-phone"
                                className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                            >
                                {copy.fields.phone} *
                            </label>
                            <input
                                id="member-phone"
                                type="tel"
                                value={draft.phone}
                                onChange={(event) => updateField("phone", event.target.value)}
                                placeholder={copy.fields.phonePlaceholder}
                                className={inputClass(Boolean(fieldErrors.phone))}
                            />
                            <p className="mt-1 text-xs text-[var(--gms-text-secondary)]">
                                {fieldErrors.phone ? (
                                    <span className="text-[var(--gms-status-danger-text)]">
                                        {fieldErrors.phone}
                                    </span>
                                ) : (
                                    copy.fields.phoneHint
                                )}
                            </p>
                        </div>

                        <div>
                            <label
                                htmlFor="member-email"
                                className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                            >
                                {copy.fields.email}
                            </label>
                            <input
                                id="member-email"
                                type="email"
                                value={draft.email}
                                onChange={(event) => updateField("email", event.target.value)}
                                placeholder={copy.fields.emailPlaceholder}
                                className={inputClass(Boolean(fieldErrors.email))}
                            />
                            {fieldErrors.email ? (
                                <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                    {fieldErrors.email}
                                </p>
                            ) : null}
                        </div>

                        <div>
                            <label
                                htmlFor="member-language"
                                className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                            >
                                {copy.fields.preferredLanguage}
                            </label>
                            <select
                                id="member-language"
                                value={draft.preferredLanguage}
                                onChange={(event) =>
                                    updateField(
                                        "preferredLanguage",
                                        event.target.value as PreferredLanguage,
                                    )
                                }
                                className={inputClass(false)}
                            >
                                <option value="en">{copy.fields.langEn}</option>
                                <option value="am">{copy.fields.langAm}</option>
                                <option value="om">{copy.fields.langOm}</option>
                            </select>
                        </div>

                        <div>
                            <label
                                htmlFor="member-gender"
                                className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                            >
                                {copy.fields.gender}
                            </label>
                            <select
                                id="member-gender"
                                value={draft.gender}
                                onChange={(event) =>
                                    updateField("gender", event.target.value as MemberGender | "")
                                }
                                className={inputClass(false)}
                            >
                                <option value="">{copy.fields.genderPlaceholder}</option>
                                <option value="male">{copy.fields.genderMale}</option>
                                <option value="female">{copy.fields.genderFemale}</option>
                                <option value="other">{copy.fields.genderOther}</option>
                            </select>
                        </div>

                        <div>
                            <label
                                htmlFor="member-dob"
                                className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                            >
                                {copy.fields.dateOfBirth}
                            </label>
                            <input
                                id="member-dob"
                                type="date"
                                max={todayIso}
                                value={draft.dateOfBirth}
                                onChange={(event) =>
                                    updateField("dateOfBirth", event.target.value)
                                }
                                className={inputClass(Boolean(fieldErrors.dateOfBirth))}
                            />
                            {fieldErrors.dateOfBirth ? (
                                <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                    {fieldErrors.dateOfBirth}
                                </p>
                            ) : null}
                        </div>

                        <div>
                            <label
                                htmlFor="member-registered-on"
                                className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                            >
                                {copy.fields.registeredOn}
                            </label>
                            <input
                                id="member-registered-on"
                                type="date"
                                value={draft.registeredOn}
                                onChange={(event) =>
                                    updateField("registeredOn", event.target.value)
                                }
                                className={inputClass(Boolean(fieldErrors.registeredOn))}
                            />
                            {fieldErrors.registeredOn ? (
                                <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                    {fieldErrors.registeredOn}
                                </p>
                            ) : null}
                        </div>

                        <div>
                            <label
                                htmlFor="member-address"
                                className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                            >
                                {copy.fields.address}
                            </label>
                            <input
                                id="member-address"
                                type="text"
                                value={draft.address}
                                onChange={(event) => updateField("address", event.target.value)}
                                placeholder={copy.fields.addressPlaceholder}
                                className={inputClass(Boolean(fieldErrors.address))}
                            />
                            {fieldErrors.address ? (
                                <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                    {fieldErrors.address}
                                </p>
                            ) : null}
                        </div>

                        <div>
                            <label
                                htmlFor="member-emergency-name"
                                className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                            >
                                {copy.fields.emergencyContactName}
                            </label>
                            <input
                                id="member-emergency-name"
                                type="text"
                                value={draft.emergencyContactName}
                                onChange={(event) =>
                                    updateField("emergencyContactName", event.target.value)
                                }
                                placeholder={copy.fields.emergencyContactNamePlaceholder}
                                className={inputClass(Boolean(fieldErrors.emergencyContactName))}
                            />
                            {fieldErrors.emergencyContactName ? (
                                <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                    {fieldErrors.emergencyContactName}
                                </p>
                            ) : null}
                        </div>

                        <div>
                            <label
                                htmlFor="member-emergency-phone"
                                className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                            >
                                {copy.fields.emergencyContactPhone}
                            </label>
                            <input
                                id="member-emergency-phone"
                                type="tel"
                                value={draft.emergencyContactPhone}
                                onChange={(event) =>
                                    updateField("emergencyContactPhone", event.target.value)
                                }
                                placeholder={copy.fields.emergencyContactPhonePlaceholder}
                                className={inputClass(
                                    Boolean(fieldErrors.emergencyContactPhone),
                                )}
                            />
                            {fieldErrors.emergencyContactPhone ? (
                                <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                    {fieldErrors.emergencyContactPhone}
                                </p>
                            ) : null}
                        </div>

                        <p className="text-xs text-[var(--gms-text-secondary)] sm:col-span-2">
                            {copy.fields.photoNote}
                        </p>
                    </div>
                ) : null}

                {step === 2 ? (
                    <div className="space-y-6">
                        <div className="space-y-3">
                            <div>
                                <h2 className="text-base font-semibold text-[var(--gms-text-primary)]">
                                    {copy.planSection.heading}
                                </h2>
                                <p className="text-sm text-[var(--gms-text-secondary)]">
                                    {copy.planSection.description}
                                </p>
                            </div>

                            {!canManageMemberships ? (
                                <p className="rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] p-3 text-sm text-[var(--gms-text-secondary)]">
                                    {copy.planSection.noPermissionNotice}
                                </p>
                            ) : plansQuery.isLoading ? (
                                <p className="text-sm text-[var(--gms-text-secondary)]">
                                    {copy.planSection.loadingPlans}
                                </p>
                            ) : plansQuery.isError ? (
                                <p className="text-sm text-[var(--gms-status-warning-text)]">
                                    {copy.planSection.plansUnavailable}
                                </p>
                            ) : (
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <div>
                                        <label
                                            htmlFor="member-plan"
                                            className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                                        >
                                            {copy.planSection.planLabel}
                                        </label>
                                        <select
                                            id="member-plan"
                                            value={selectedPlanId}
                                            onChange={(event) => {
                                                const nextId = event.target.value;
                                                setSelectedPlanId(nextId);
                                                const match = plansQuery.data?.items.find(
                                                    (item) => item.id === nextId,
                                                );
                                                if (match) {
                                                    setPaymentAmount(String(match.price));
                                                }
                                            }}
                                            className={inputClass(false)}
                                        >
                                            <option value="">{copy.planSection.noPlanOption}</option>
                                            {(plansQuery.data?.items ?? []).map((plan) => (
                                                <option key={plan.id} value={plan.id}>
                                                    {plan.name} — {plan.durationDays}{" "}
                                                    {copy.planSection.daysSuffix} (
                                                    {formatEtbString(plan.price)})
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    {selectedPlanId ? (
                                        <div>
                                            <label
                                                htmlFor="member-plan-start"
                                                className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                                            >
                                                {copy.planSection.startDateLabel}
                                            </label>
                                            <input
                                                id="member-plan-start"
                                                type="date"
                                                value={membershipStartDate}
                                                onChange={(event) =>
                                                    setMembershipStartDate(event.target.value)
                                                }
                                                className={inputClass(false)}
                                            />
                                        </div>
                                    ) : null}
                                </div>
                            )}
                        </div>

                        {canManageTrainers ? (
                            <div className="space-y-3 border-t border-[var(--gms-border)] pt-5">
                                <h2 className="text-base font-semibold text-[var(--gms-text-primary)]">
                                    {copy.trainerSection.heading}
                                </h2>

                                {trainersQuery.isLoading ? (
                                    <p className="text-sm text-[var(--gms-text-secondary)]">
                                        {copy.trainerSection.loadingTrainers}
                                    </p>
                                ) : trainersQuery.isError ? (
                                    <p className="text-sm text-[var(--gms-status-warning-text)]">
                                        {copy.trainerSection.trainersUnavailable}
                                    </p>
                                ) : (
                                    <div className="max-w-md">
                                        <label
                                            htmlFor="member-trainer"
                                            className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                                        >
                                            {copy.trainerSection.trainerLabel}
                                        </label>
                                        <select
                                            id="member-trainer"
                                            value={selectedTrainerId}
                                            onChange={(event) =>
                                                setSelectedTrainerId(event.target.value)
                                            }
                                            className={inputClass(false)}
                                        >
                                            <option value="">
                                                {copy.trainerSection.noTrainerOption}
                                            </option>
                                            {(trainersQuery.data?.items ?? []).map((trainer) => (
                                                <option key={trainer.id} value={trainer.id}>
                                                    {getTrainerDisplayName(trainer)}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                            </div>
                        ) : null}
                    </div>
                ) : null}

                {step === 3 ? (
                    <div className="space-y-5">
                        <div>
                            <h2 className="text-base font-semibold text-[var(--gms-text-primary)]">
                                {copy.paymentSection.heading}
                            </h2>
                            <p className="text-sm text-[var(--gms-text-secondary)]">
                                {copy.paymentSection.description}
                            </p>
                        </div>

                        {!canRecordPayments ? (
                            <p className="rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] p-3 text-sm text-[var(--gms-text-secondary)]">
                                {copy.paymentSection.noPermissionNotice}
                            </p>
                        ) : (
                            <div className="space-y-4">
                                <div className="max-w-md">
                                    <label
                                        htmlFor="member-payment-method"
                                        className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                                    >
                                        {copy.paymentSection.methodLabel}
                                    </label>
                                    <select
                                        id="member-payment-method"
                                        value={paymentMethod}
                                        onChange={(event) => {
                                            setPaymentMethod(
                                                event.target.value as PaymentMethodChoice,
                                            );
                                            setFieldErrors({});
                                        }}
                                        className={inputClass(false)}
                                    >
                                        <option value="none">{copy.paymentSection.skipOption}</option>
                                        <option value="cash">{copy.paymentSection.cashOption}</option>
                                        <option value="bank_transfer">
                                            {copy.paymentSection.bankTransferOption}
                                        </option>
                                        <option value="telebirr">
                                            {copy.paymentSection.telebirrOption}
                                        </option>
                                    </select>
                                </div>

                                {/* TODO(payments): replace with proof photo upload & reference input in Part 7 */}
                                {paymentMethod === "bank_transfer" ||
                                    paymentMethod === "telebirr" ? (
                                    <p className="rounded-xl border border-[var(--gms-status-info)]/30 bg-[var(--gms-status-info-bg)] p-3.5 text-sm text-[var(--gms-status-info-text)]">
                                        {copy.paymentSection.transferTodoNotice}
                                    </p>
                                ) : null}

                                {paymentMethod === "cash" ? (
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <div>
                                            <label
                                                htmlFor="member-payment-amount"
                                                className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                                            >
                                                {copy.paymentSection.amountLabel} *
                                            </label>
                                            <input
                                                id="member-payment-amount"
                                                type="text"
                                                inputMode="decimal"
                                                value={paymentAmount}
                                                onChange={(event) => {
                                                    setPaymentAmount(event.target.value);
                                                    if (fieldErrors.amount) {
                                                        setFieldErrors({});
                                                    }
                                                }}
                                                placeholder={copy.paymentSection.amountPlaceholder}
                                                className={inputClass(Boolean(fieldErrors.amount))}
                                            />
                                            {fieldErrors.amount ? (
                                                <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                                    {fieldErrors.amount}
                                                </p>
                                            ) : null}
                                        </div>

                                        <div>
                                            <label
                                                htmlFor="member-payment-note"
                                                className="mb-1.5 block text-sm font-medium text-[var(--gms-text-primary)]"
                                            >
                                                {copy.paymentSection.noteLabel}
                                            </label>
                                            <input
                                                id="member-payment-note"
                                                type="text"
                                                value={paymentNote}
                                                onChange={(event) => setPaymentNote(event.target.value)}
                                                placeholder={copy.paymentSection.notePlaceholder}
                                                className={inputClass(false)}
                                            />
                                        </div>

                                        <p className="text-xs text-[var(--gms-text-secondary)] sm:col-span-2">
                                            {canVerifyPayments
                                                ? copy.paymentSection.verifyNotice
                                                : copy.paymentSection.pendingNotice}
                                        </p>
                                    </div>
                                ) : null}
                            </div>
                        )}
                    </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--gms-border)] pt-5">
                    <div>
                        {step > 1 ? (
                            <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
                                className="inline-flex min-h-[42px] items-center rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-4 py-2 text-sm font-medium text-[var(--gms-text-primary)] transition hover:bg-[var(--gms-bg-surface-hover)] disabled:opacity-50"
                            >
                                {copy.actions.back}
                            </button>
                        ) : null}
                    </div>

                    <div className="flex items-center gap-3">
                        {step === 1 ? (
                            <button
                                type="button"
                                onClick={handleNextFromStep1}
                                className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[var(--gms-brand-primary-hover)]"
                            >
                                {copy.actions.next}
                            </button>
                        ) : step === 2 ? (
                            <button
                                type="button"
                                onClick={handleNextFromStep2}
                                className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[var(--gms-brand-primary-hover)]"
                            >
                                {copy.actions.next}
                            </button>
                        ) : (
                            <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={() => {
                                    void handleSubmit();
                                }}
                                className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[var(--gms-brand-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {isSubmitting ? copy.actions.saving : copy.actions.save}
                            </button>
                        )}
                    </div>
                </div>
            </section>
        </div>
    );
}