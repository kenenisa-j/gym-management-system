import type { ApiClientError } from "@/lib/api/errors";
import { getAddisTodayIso } from "@/lib/members/registration";

export const PLAN_DURATION_PRESETS = [
    { label: "Weekly", days: 7 },
    { label: "Monthly", days: 30 },
    { label: "3 Months", days: 90 },
    { label: "6 Months", days: 180 },
    { label: "Annual", days: 365 },
] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Adds whole calendar days to a YYYY-MM-DD date string safely in UTC.
 */
export function addDaysToIsoDate(isoDate: string, days: number): string {
    const datePart = isoDate.slice(0, 10);
    if (!DATE_RE.test(datePart)) {
        return datePart;
    }
    const [year, month, day] = datePart.split("-").map(Number);
    const utc = new Date(Date.UTC(year, month - 1, day + days));
    return utc.toISOString().slice(0, 10);
}

/**
 * Part 6 renewal rule:
 * - If the current membership ends today or in the future, start the day after `endDate`.
 * - If already expired, start today (Africa/Addis_Ababa).
 */
export function getDefaultRenewalStartDate(
    currentEndDate: string,
    todayIso: string = getAddisTodayIso(),
): string {
    const endPart = currentEndDate.slice(0, 10);
    if (!DATE_RE.test(endPart)) {
        return todayIso;
    }
    return endPart >= todayIso ? addDaysToIsoDate(endPart, 1) : todayIso;
}

/**
 * Validates and normalizes a non-negative money string (allows "0" / "0.00")
 * using string logic only (no float arithmetic).
 */
export function normalizeNonNegativeMoneyString(raw: string): string | null {
    const cleaned = raw.trim().replace(/,/g, "");
    if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) {
        return null;
    }
    const [wholeRaw, fracRaw = ""] = cleaned.split(".");
    const whole = wholeRaw.replace(/^0+(?=\d)/, "");
    const frac = fracRaw.padEnd(2, "0");
    return `${whole}.${frac}`;
}

/**
 * Boundary-only conversion for backend Zod schemas (`createPlanSchema`,
 * `createSpecialOfferSchema`, `assignMembershipSchema`, `renewMembershipSchema`)
 * that strictly require JSON numbers instead of decimal strings.
 */
export function toApiMoneyNumber(validatedTwoDecimalString: string): number {
    return Number(validatedTwoDecimalString);
}

/**
 * Formats membership overlap conflict errors (`409 MEMBERSHIP_OVERLAP`) into
 * a readable list of conflicting date ranges when provided by the API.
 */
export function formatOverlapErrorMessage(error: ApiClientError): string {
    const rawDetails = error.details;
    const conflicts: string[] = [];

    if (Array.isArray(rawDetails)) {
        for (const item of rawDetails) {
            if (item && typeof item === "object") {
                const rec = item as Record<string, unknown>;
                const start = rec.startDate ?? rec.start_date;
                const end = rec.endDate ?? rec.end_date;
                const plan = rec.planName ?? rec.plan_name;
                if (typeof start === "string" && typeof end === "string") {
                    conflicts.push(
                        typeof plan === "string"
                            ? `${plan} (${start.slice(0, 10)} – ${end.slice(0, 10)})`
                            : `${start.slice(0, 10)} – ${end.slice(0, 10)}`,
                    );
                }
            }
        }
    } else if (rawDetails && typeof rawDetails === "object") {
        const rec = rawDetails as Record<string, unknown>;
        const list = rec.conflicts ?? rec.overlapping;
        if (Array.isArray(list)) {
            for (const item of list) {
                if (item && typeof item === "object") {
                    const entry = item as Record<string, unknown>;
                    const start = entry.startDate ?? entry.start_date;
                    const end = entry.endDate ?? entry.end_date;
                    if (typeof start === "string" && typeof end === "string") {
                        conflicts.push(`${start.slice(0, 10)} – ${end.slice(0, 10)}`);
                    }
                }
            }
        }
    }

    if (conflicts.length > 0) {
        return `${error.message} Conflicting dates: ${conflicts.join(", ")}.`;
    }
    return error.message;
}