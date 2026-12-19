import { normalizePositiveMoneyString } from "@/lib/members/registration";
import type { PaymentMethod, PaymentType } from "@/lib/payments/types";

const MAX_CENTS = BigInt("999999999999"); // 9,999,999,999.99 ETB

/**
 * Converts a validated positive money string to BigInt cents (no floats).
 */
export function moneyStringToCents(raw: string): bigint | null {
    const normalized = normalizePositiveMoneyString(raw);
    if (!normalized) {
        return null;
    }
    const [whole, frac] = normalized.split(".");
    return BigInt(whole) * BigInt(100) + BigInt(frac);
}

/**
 * Validates record payment inputs mirroring `recordPaymentSchema`.
 */
export function validateRecordPaymentInput(input: {
    paymentType: PaymentType;
    method: PaymentMethod;
    amount: string;
    memberId?: string;
    membershipId?: string;
    trainerId?: string;
    referenceNo?: string;
    note?: string;
}): Record<string, string> {
    const errors: Record<string, string> = {};

    const cents = moneyStringToCents(input.amount);
    if (cents === null || cents > MAX_CENTS) {
        errors.amount = "Enter a valid amount between 0.01 and 9,999,999,999.99 ETB.";
    }

    if (
        input.method !== "cash" &&
        (!input.referenceNo || input.referenceNo.trim().length < 2)
    ) {
        errors.referenceNo =
            "Reference number is required for bank transfer and Telebirr payments.";
    }

    if (
        (input.paymentType === "membership" ||
            input.paymentType === "personal_training") &&
        !input.memberId?.trim()
    ) {
        errors.memberId = "Please select a member.";
    }

    if (input.paymentType === "membership" && !input.membershipId?.trim()) {
        errors.membershipId = "Please select a membership.";
    }

    if (input.paymentType === "personal_training" && !input.trainerId?.trim()) {
        errors.trainerId = "Please select a trainer.";
    }

    if (
        input.paymentType === "product_sale" &&
        (!input.note || input.note.trim().length === 0)
    ) {
        errors.note = "Describe what product was sold.";
    }

    return errors;
}

/**
 * Validates refund amount against server-provided `refundableAmount` using BigInt cents.
 */
export function validateRefundInput(params: {
    amount: string;
    refundableAmount: string;
    reason: string;
}): Record<string, string> {
    const errors: Record<string, string> = {};
    const refundCents = moneyStringToCents(params.amount);
    const maxCents = moneyStringToCents(params.refundableAmount);

    if (refundCents === null) {
        errors.amount = "Enter a positive refund amount.";
    } else if (maxCents === null || refundCents > maxCents) {
        errors.amount = `Refund cannot exceed ${params.refundableAmount} ETB.`;
    }

    if (params.reason.trim().length < 2) {
        errors.reason = "Refund reason must be at least 2 characters.";
    }

    return errors;
}

export function isHttpsUrl(value: string): boolean {
    return value.trim().startsWith("https://");
}