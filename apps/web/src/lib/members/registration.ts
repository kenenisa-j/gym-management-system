import {
    isValidPhoneNumber,
    normalizePhoneInput,
} from "@/lib/format/phone";
import type { MemberGender } from "@/lib/members/types";
import { en } from "@/messages/en";

export type PreferredLanguage = "en" | "am" | "om";
export type PaymentMethodChoice = "none" | "cash" | "bank_transfer" | "telebirr";

export interface MemberDetailsDraft {
    fullName: string;
    phone: string;
    email: string;
    preferredLanguage: PreferredLanguage;
    gender: MemberGender | "";
    dateOfBirth: string;
    address: string;
    emergencyContactName: string;
    emergencyContactPhone: string;
    registeredOn: string;
}

export interface CreateMemberPayload {
    fullName: string;
    phone: string;
    email?: string;
    preferredLanguage: PreferredLanguage;
    gender?: MemberGender;
    dateOfBirth?: string;
    address?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    registeredOn?: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Returns today's calendar date (YYYY-MM-DD) in Africa/Addis_Ababa time.
 */
export function getAddisTodayIso(now: Date = new Date()): string {
    const formatter = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Africa/Addis_Ababa",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    });
    return formatter.format(now);
}

/**
 * Validates and normalizes a money input into a 2-decimal string ("1500.00")
 * strictly greater than 0 using string logic only (no float arithmetic).
 */
export function normalizePositiveMoneyString(raw: string): string | null {
    const cleaned = raw.trim().replace(/,/g, "");
    if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) {
        return null;
    }
    const [wholeRaw, fracRaw = ""] = cleaned.split(".");
    const whole = wholeRaw.replace(/^0+(?=\d)/, "");
    const frac = fracRaw.padEnd(2, "0");
    if (whole === "0" && frac === "00") {
        return null;
    }
    return `${whole}.${frac}`;
}

/**
 * Formats a money string as "1,500.00 ETB" using string manipulation only.
 */
export function formatEtbString(raw: string | number | null | undefined): string {
    if (raw === null || raw === undefined || String(raw).trim() === "") {
        return en.ui.common.emptyValue;
    }
    const cleaned = String(raw).trim();
    const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
    if (!match) {
        return `${cleaned} ${en.ui.common.currencyCode}`;
    }
    const sign = match[1];
    const grouped = match[2].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const decimals = (match[3] ?? "").padEnd(2, "0");
    return `${sign}${grouped}.${decimals} ${en.ui.common.currencyCode}`;
}

/**
 * Validates Step 1 member registration fields mirroring `createMemberSchema`.
 */
export function validateMemberDetails(
    draft: MemberDetailsDraft,
    todayIso: string = getAddisTodayIso(),
): Record<string, string> {
    const errors: Record<string, string> = {};
    const v = en.members.register.validation;

    const fullName = draft.fullName.trim();
    if (fullName.length < 2) {
        errors.fullName = v.fullNameRequired;
    } else if (fullName.length > 120) {
        errors.fullName = v.fullNameTooLong;
    }

    if (!draft.phone.trim()) {
        errors.phone = v.phoneRequired;
    } else if (!isValidPhoneNumber(draft.phone)) {
        errors.phone = v.phoneInvalid;
    }

    const email = draft.email.trim();
    if (email && !EMAIL_RE.test(email)) {
        errors.email = v.emailInvalid;
    }

    if (draft.dateOfBirth.trim()) {
        const dob = draft.dateOfBirth.trim();
        if (!DATE_RE.test(dob)) {
            errors.dateOfBirth = v.dateInvalid;
        } else if (dob >= todayIso) {
            errors.dateOfBirth = v.dateOfBirthPast;
        }
    }

    if (draft.address.trim().length > 255) {
        errors.address = v.addressTooLong;
    }

    if (draft.emergencyContactName.trim().length > 120) {
        errors.emergencyContactName = v.emergencyNameTooLong;
    }

    if (
        draft.emergencyContactPhone.trim() &&
        !isValidPhoneNumber(draft.emergencyContactPhone)
    ) {
        errors.emergencyContactPhone = v.emergencyPhoneInvalid;
    }

    if (draft.registeredOn.trim() && !DATE_RE.test(draft.registeredOn.trim())) {
        errors.registeredOn = v.dateInvalid;
    }

    return errors;
}

/**
 * Builds the exact JSON payload expected by `POST /api/v1/members`.
 */
export function buildCreateMemberPayload(
    draft: MemberDetailsDraft,
): CreateMemberPayload {
    const payload: CreateMemberPayload = {
        fullName: draft.fullName.trim(),
        phone: normalizePhoneInput(draft.phone),
        preferredLanguage: draft.preferredLanguage,
    };

    const email = draft.email.trim();
    if (email) payload.email = email;

    if (draft.gender) payload.gender = draft.gender;

    const dob = draft.dateOfBirth.trim();
    if (dob) payload.dateOfBirth = dob;

    const address = draft.address.trim();
    if (address) payload.address = address;

    const emergencyName = draft.emergencyContactName.trim();
    if (emergencyName) payload.emergencyContactName = emergencyName;

    const emergencyPhone = draft.emergencyContactPhone.trim();
    if (emergencyPhone) {
        payload.emergencyContactPhone = normalizePhoneInput(emergencyPhone);
    }

    const registeredOn = draft.registeredOn.trim();
    if (registeredOn) payload.registeredOn = registeredOn;

    return payload;
}

/**
 * Validates optional payment step inputs.
 */
export function validateFirstPayment(params: {
    method: PaymentMethodChoice;
    amount: string;
}): Record<string, string> {
    const errors: Record<string, string> = {};
    if (params.method !== "cash") {
        return errors;
    }
    if (!normalizePositiveMoneyString(params.amount)) {
        errors.amount = en.members.register.validation.amountInvalid;
    }
    return errors;
}