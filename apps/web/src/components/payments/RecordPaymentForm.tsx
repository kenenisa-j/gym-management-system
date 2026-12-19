"use client";

import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useApiQuery } from "@/hooks/useApiQuery";
import { ApiClientError } from "@/lib/api/errors";
import {
    generateIdempotencyKey,
    proxyFetch,
} from "@/lib/api/proxy-client";
import { formatEtbString, normalizePositiveMoneyString } from "@/lib/members/registration";
import type { PaginatedMembersData } from "@/lib/members/types";
import type { PaginatedMembershipsData } from "@/lib/memberships/types";
import {
    isHttpsUrl,
    validateRecordPaymentInput,
} from "@/lib/payments/helpers";
import type {
    PaymentMethod,
    PaymentResponse,
    PaymentType,
    SignedFileUrlResponse,
    UploadedFileMeta,
} from "@/lib/payments/types";
import { en } from "@/messages/en";

export interface RecordPaymentFormProps {
    canVerify: boolean;
    defaultPaymentType?: PaymentType;
    lockPaymentType?: boolean;
    defaultMemberId?: string;
    defaultMembershipId?: string;
    onSuccess: (message: string) => void;
    onCancel: () => void;
}

interface TrainerOption {
    id: string;
    fullName?: string;
    user?: { fullName?: string };
}

export function RecordPaymentForm({
    canVerify,
    defaultPaymentType = "membership",
    lockPaymentType = false,
    defaultMemberId = "",
    defaultMembershipId = "",
    onSuccess,
    onCancel,
}: RecordPaymentFormProps) {
    const copy = en.payments.form;

    const [paymentType, setPaymentType] =
        useState<PaymentType>(defaultPaymentType);
    const [method, setMethod] = useState<PaymentMethod>("cash");
    const [memberId, setMemberId] = useState(defaultMemberId);
    const [membershipId, setMembershipId] = useState(defaultMembershipId);
    const [trainerId, setTrainerId] = useState("");
    const [amount, setAmount] = useState("");
    const [referenceNo, setReferenceNo] = useState("");
    const [note, setNote] = useState("");
    const [verifyImmediately, setVerifyImmediately] = useState(canVerify);
    const [proofFile, setProofFile] = useState<File | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    const [formError, setFormError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const idempotencyKeyRef = useRef(generateIdempotencyKey());
    const inFlightRef = useRef(false);

    const membersQuery = useApiQuery<PaginatedMembersData>({
        path: "members",
        query: { limit: 100, sortBy: "fullName", sortOrder: "asc" },
        enabled: paymentType === "membership" || paymentType === "personal_training" || paymentType === "other",
    });

    const membershipsQuery = useApiQuery<PaginatedMembershipsData>({
        path: "memberships",
        query: { memberId, limit: 50 },
        enabled: paymentType === "membership" && Boolean(memberId),
    });

    const trainersQuery = useApiQuery<{ items: TrainerOption[] }>({
        path: "trainers",
        query: { limit: 100, isActive: true },
        enabled: paymentType === "personal_training",
    });

    const needsRef = method !== "cash";
    const memberOptions = membersQuery.data?.items ?? [];
    const membershipOptions = membershipsQuery.data?.items ?? [];
    const trainerOptions = trainersQuery.data?.items ?? [];

    const title = useMemo(
        () =>
            paymentType === "product_sale" && lockPaymentType
                ? copy.saleHeading
                : copy.heading,
        [paymentType, lockPaymentType, copy.saleHeading, copy.heading],
    );

    function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0] ?? null;
        setProofFile(file);
    }

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (inFlightRef.current) return;

        const errors = validateRecordPaymentInput({
            paymentType,
            method,
            amount,
            memberId,
            membershipId,
            trainerId,
            referenceNo,
            note,
        });
        if (Object.keys(errors).length > 0) {
            setFieldErrors(errors);
            return;
        }

        const normalizedAmount = normalizePositiveMoneyString(amount);
        if (!normalizedAmount) return;

        inFlightRef.current = true;
        setSaving(true);
        setFieldErrors({});
        setFormError(null);

        try {
            const paymentRes = await proxyFetch<PaymentResponse>({
                path: "payments",
                method: "POST",
                idempotency: idempotencyKeyRef.current,
                body: {
                    paymentType,
                    method,
                    amount: normalizedAmount,
                    ...(memberId ? { memberId } : {}),
                    ...(paymentType === "membership" && membershipId
                        ? { membershipId }
                        : {}),
                    ...(paymentType === "personal_training" && trainerId
                        ? { trainerId }
                        : {}),
                    ...(referenceNo.trim() ? { referenceNo: referenceNo.trim() } : {}),
                    ...(note.trim() ? { note: note.trim() } : {}),
                    ...(canVerify && method === "cash" ? { verifyImmediately } : {}),
                },
            });

            const createdPayment = paymentRes.data.payment;
            let successMsg = `${copy.createdSuccess} (#${createdPayment.receiptNo})`;

            if (proofFile) {
                try {
                    const fd = new FormData();
                    fd.append("file", proofFile);
                    fd.append("purpose", "payment_proof");

                    const uploaded = await proxyFetch<UploadedFileMeta>({
                        path: "files",
                        method: "POST",
                        body: fd,
                        idempotency: false,
                    });

                    const signed = await proxyFetch<SignedFileUrlResponse>({
                        path: `files/${uploaded.data.id}`,
                        method: "GET",
                        idempotency: false,
                    });

                    if (isHttpsUrl(signed.data.url)) {
                        await proxyFetch({
                            path: `payments/${createdPayment.id}/attachments`,
                            method: "POST",
                            body: {
                                fileUrl: signed.data.url,
                                mimeType: uploaded.data.mime_type,
                            },
                        });
                    } else {
                        successMsg = copy.createdWithLocalFileNote.replace(
                            "{id}",
                            uploaded.data.id,
                        );
                    }
                } catch (uploadErr) {
                    const msg =
                        uploadErr instanceof ApiClientError
                            ? uploadErr.message
                            : en.auth.errors.UNKNOWN_ERROR;
                    successMsg = `${successMsg} ${copy.uploadFailedNote} ${msg}`;
                }
            }

            idempotencyKeyRef.current = generateIdempotencyKey();
            onSuccess(successMsg);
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
            setFieldErrors(apiError.fieldErrors);
        } finally {
            inFlightRef.current = false;
            setSaving(false);
        }
    }

    const inputClass =
        "block h-10 w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm text-[var(--gms-text-primary)] focus:border-[var(--gms-brand-primary)] focus:outline-none";

    return (
        <form
            onSubmit={(e) => {
                void handleSubmit(e);
            }}
            className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5"
        >
            <h2 className="text-base font-semibold">{title}</h2>

            {formError ? (
                <p
                    role="alert"
                    className="rounded-xl border border-[var(--gms-status-danger)]/30 bg-[var(--gms-status-danger-bg)] p-3 text-sm text-[var(--gms-status-danger-text)]"
                >
                    {formError}
                </p>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {!lockPaymentType ? (
                    <div>
                        <label className="mb-1 block text-sm font-medium">
                            {copy.typeLabel}
                        </label>
                        <select
                            value={paymentType}
                            onChange={(e) => {
                                setPaymentType(e.target.value as PaymentType);
                                setFieldErrors({});
                            }}
                            className={inputClass}
                        >
                            <option value="membership">{en.payments.types.membership}</option>
                            <option value="personal_training">
                                {en.payments.types.personal_training}
                            </option>
                            <option value="product_sale">
                                {en.payments.types.product_sale}
                            </option>
                            <option value="other">{en.payments.types.other}</option>
                        </select>
                    </div>
                ) : null}

                <div>
                    <label className="mb-1 block text-sm font-medium">
                        {copy.methodLabel}
                    </label>
                    <select
                        value={method}
                        onChange={(e) => {
                            const next = e.target.value as PaymentMethod;
                            setMethod(next);
                            if (next !== "cash") setVerifyImmediately(false);
                            setFieldErrors({});
                        }}
                        className={inputClass}
                    >
                        <option value="cash">{en.payments.methods.cash}</option>
                        <option value="bank_transfer">
                            {en.payments.methods.bank_transfer}
                        </option>
                        <option value="telebirr">{en.payments.methods.telebirr}</option>
                    </select>
                </div>

                <div>
                    <label className="mb-1 block text-sm font-medium">
                        {copy.amountLabel} *
                    </label>
                    <input
                        type="text"
                        inputMode="decimal"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder={copy.amountPlaceholder}
                        className={inputClass}
                    />
                    {fieldErrors.amount ? (
                        <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                            {fieldErrors.amount}
                        </p>
                    ) : null}
                </div>

                {paymentType === "membership" ||
                    paymentType === "personal_training" ||
                    paymentType === "other" ? (
                    <div>
                        <label className="mb-1 block text-sm font-medium">
                            {copy.memberLabel}
                            {paymentType !== "other" ? " *" : ""}
                        </label>
                        <select
                            value={memberId}
                            onChange={(e) => {
                                setMemberId(e.target.value);
                                setMembershipId("");
                            }}
                            className={inputClass}
                        >
                            <option value="">{copy.selectMember}</option>
                            {memberOptions.map((m) => (
                                <option key={m.id} value={m.id}>
                                    {m.fullName} ({m.membershipCode})
                                </option>
                            ))}
                        </select>
                        {fieldErrors.memberId ? (
                            <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                {fieldErrors.memberId}
                            </p>
                        ) : null}
                    </div>
                ) : null}

                {paymentType === "membership" ? (
                    <div>
                        <label className="mb-1 block text-sm font-medium">
                            {copy.membershipLabel} *
                        </label>
                        <select
                            value={membershipId}
                            onChange={(e) => {
                                const nextId = e.target.value;
                                setMembershipId(nextId);
                                const ms = membershipOptions.find((item) => item.id === nextId);
                                if (ms && !amount.trim()) {
                                    setAmount(String(ms.priceCharged));
                                }
                            }}
                            disabled={!memberId}
                            className={inputClass}
                        >
                            <option value="">{copy.selectMembership}</option>
                            {membershipOptions.map((ms) => (
                                <option key={ms.id} value={ms.id}>
                                    {ms.planName} ({formatEtbString(ms.priceCharged)})
                                </option>
                            ))}
                        </select>
                        {fieldErrors.membershipId ? (
                            <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                {fieldErrors.membershipId}
                            </p>
                        ) : null}
                    </div>
                ) : null}

                {paymentType === "personal_training" ? (
                    <div>
                        <label className="mb-1 block text-sm font-medium">
                            {copy.trainerLabel} *
                        </label>
                        <select
                            value={trainerId}
                            onChange={(e) => setTrainerId(e.target.value)}
                            className={inputClass}
                        >
                            <option value="">{copy.selectTrainer}</option>
                            {trainerOptions.map((t) => (
                                <option key={t.id} value={t.id}>
                                    {t.fullName ?? t.user?.fullName ?? `Trainer #${t.id}`}
                                </option>
                            ))}
                        </select>
                        {fieldErrors.trainerId ? (
                            <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                {fieldErrors.trainerId}
                            </p>
                        ) : null}
                    </div>
                ) : null}

                {needsRef ? (
                    <div>
                        <label className="mb-1 block text-sm font-medium">
                            {copy.referenceLabel} *
                        </label>
                        <input
                            type="text"
                            value={referenceNo}
                            onChange={(e) => setReferenceNo(e.target.value)}
                            placeholder={copy.referencePlaceholder}
                            className={inputClass}
                        />
                        {fieldErrors.referenceNo ? (
                            <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                                {fieldErrors.referenceNo}
                            </p>
                        ) : null}
                    </div>
                ) : null}

                <div className="sm:col-span-2">
                    <label className="mb-1 block text-sm font-medium">
                        {copy.noteLabel}
                        {paymentType === "product_sale" ? " *" : ""}
                    </label>
                    <input
                        type="text"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder={copy.notePlaceholder}
                        className={inputClass}
                    />
                    {fieldErrors.note ? (
                        <p className="mt-1 text-xs text-[var(--gms-status-danger-text)]">
                            {fieldErrors.note}
                        </p>
                    ) : null}
                </div>

                <div>
                    <label className="mb-1 block text-sm font-medium">
                        {copy.proofLabel}
                    </label>
                    <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        onChange={handleFileChange}
                        className="block w-full text-xs text-[var(--gms-text-secondary)] file:mr-2 file:rounded-lg file:border file:border-[var(--gms-border)] file:bg-[var(--gms-bg-surface-muted)] file:px-3 file:py-1.5 file:text-xs file:font-medium"
                    />
                    <p className="mt-1 text-xs text-[var(--gms-text-muted)]">
                        {copy.proofHint}
                    </p>
                </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                {canVerify && method === "cash" ? (
                    <label className="inline-flex items-center gap-2 text-sm">
                        <input
                            type="checkbox"
                            checked={verifyImmediately}
                            onChange={(e) => setVerifyImmediately(e.target.checked)}
                            className="h-4 w-4 rounded"
                        />
                        <span>{copy.verifyNowLabel}</span>
                    </label>
                ) : (
                    <div />
                )}

                <div className="flex gap-2">
                    <button
                        type="button"
                        disabled={saving}
                        onClick={onCancel}
                        className="min-h-[40px] rounded-xl border border-[var(--gms-border)] px-4 text-sm font-medium"
                    >
                        {copy.cancelButton}
                    </button>
                    <button
                        type="submit"
                        disabled={saving}
                        className="min-h-[40px] rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-50"
                    >
                        {saving ? copy.submittingButton : copy.submitButton}
                    </button>
                </div>
            </div>
        </form>
    );
}