const E164_REGEX = /^\+[1-9][0-9]{7,14}$/;
const ET_LOCAL_REGEX = /^0([79][0-9]{8})$/;

/**
 * Mirrors backend phone normalization (`validators/auth.ts`):
 * strips spaces, parentheses, and hyphens; converts Ethiopian `09...` / `07...`
 * local numbers to `+2519...` / `+2517...`.
 */
export function normalizePhoneInput(raw: string): string {
    const cleaned = raw.replace(/[\s()-]+/g, "").trim();
    const etMatch = ET_LOCAL_REGEX.exec(cleaned);
    if (etMatch) {
        return `+251${etMatch[1]}`;
    }
    return cleaned;
}

/**
 * Validates whether a raw phone input normalizes to a valid E.164 phone number.
 */
export function isValidPhoneNumber(raw: string): boolean {
    return E164_REGEX.test(normalizePhoneInput(raw));
}

/**
 * Formats an E.164 Ethiopian phone number for calm, readable display
 * while falling back to the raw value for non-Ethiopian numbers.
 */
export function formatPhoneDisplay(raw: string | null | undefined): string {
    if (!raw) {
        return "—";
    }
    const normalized = normalizePhoneInput(raw);
    const etMatch = /^\+251([79])([0-9]{2})([0-9]{3})([0-9]{3})$/.exec(normalized);
    if (etMatch) {
        return `+251 ${etMatch[1]}${etMatch[2]} ${etMatch[3]} ${etMatch[4]}`;
    }
    return normalized;
}