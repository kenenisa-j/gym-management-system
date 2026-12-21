import { createApiErrorFromEnvelope } from "@/lib/api/errors";
import type { ApiErrorEnvelope } from "@/lib/api/types";
import {
    EXPENSE_CATEGORIES,
    type ExpenseCategory,
    type FinancePeriodPreset,
    type PaginatedResult,
} from "./types";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SIGNED_MONEY_RE = /^-?\d+(?:\.\d{1,2})?$/;
const POSITIVE_MONEY_RE = /^\d+(?:\.\d{1,2})?$/;
const MAX_MONEY_CENTS = BigInt("999999999999");

export const ADDIS_TIME_ZONE = "Africa/Addis_Ababa";

/**
 * Returns today's date in Addis Ababa as YYYY-MM-DD.
 */
export function getAddisTodayIso(now: Date = new Date()): string {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: ADDIS_TIME_ZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(now);

    const year = parts.find((p) => p.type === "year")?.value ?? "1970";
    const month = parts.find((p) => p.type === "month")?.value ?? "01";
    const day = parts.find((p) => p.type === "day")?.value ?? "01";
    return `${year}-${month}-${day}`;
}

function parseIsoParts(iso: string): Date {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

function formatUtcIso(date: Date): string {
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, "0");
    const d = String(date.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

/**
 * Computes inclusive { from, to } YYYY-MM-DD dates for quick period presets.
 */
export function getPeriodDateRange(
    preset: Exclude<FinancePeriodPreset, "custom">,
    todayIso: string = getAddisTodayIso(),
): { from: string; to: string } {
    if (preset === "today") {
        return { from: todayIso, to: todayIso };
    }

    const todayDate = parseIsoParts(todayIso);
    if (preset === "thisWeek") {
        // Monday-based week start.
        const dayOfWeek = todayDate.getUTCDay();
        const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
        todayDate.setUTCDate(todayDate.getUTCDate() - diffToMonday);
        return { from: formatUtcIso(todayDate), to: todayIso };
    }

    if (preset === "thisMonth") {
        return { from: `${todayIso.slice(0, 7)}-01`, to: todayIso };
    }

    return { from: `${todayIso.slice(0, 4)}-01-01`, to: todayIso };
}

/**
 * Parses a decimal ETB string (supports negative net profit) into BigInt cents.
 */
export function signedMoneyToCents(raw: string | null | undefined): bigint {
    if (!raw) return BigInt(0);
    const trimmed = raw.trim();
    if (!SIGNED_MONEY_RE.test(trimmed)) return BigInt(0);

    const negative = trimmed.startsWith("-");
    const unsigned = negative ? trimmed.slice(1) : trimmed;
    const [whole = "0", frac = ""] = unsigned.split(".");
    const cents =
        BigInt(whole) * BigInt(100) + BigInt(frac.padEnd(2, "0").slice(0, 2));
    return negative ? -cents : cents;
}

/**
 * Computes an integer percentage (0..100) from BigInt cents for CSS bars.
 */
export function computeBarPercent(valueCents: bigint, maxCents: bigint): number {
    const absVal = valueCents < BigInt(0) ? -valueCents : valueCents;
    const absMax = maxCents < BigInt(0) ? -maxCents : maxCents;
    if (absMax === BigInt(0) || absVal === BigInt(0)) return 0;
    const pct = Number((absVal * BigInt(100)) / absMax);
    if (pct < 2) return 2;
    return pct > 100 ? 100 : pct;
}

/**
 * Returns true if a money string is strictly positive, <= 9,999,999,999.99,
 * and has at most 2 decimal places.
 */
export function isValidPositiveMoneyString(raw: string): boolean {
    const trimmed = raw.trim();
    if (!POSITIVE_MONEY_RE.test(trimmed)) return false;
    const [whole = "0", frac = ""] = trimmed.split(".");
    const cents =
        BigInt(whole) * BigInt(100) + BigInt(frac.padEnd(2, "0").slice(0, 2));
    return cents > BigInt(0) && cents <= MAX_MONEY_CENTS;
}

/**
 * Normalizes a validated positive money input into a 2-decimal string.
 */
export function normalizeMoneyString(raw: string): string {
    const [whole = "0", frac = ""] = raw.trim().split(".");
    const normalizedWhole = BigInt(whole).toString();
    return `${normalizedWhole}.${frac.padEnd(2, "0").slice(0, 2)}`;
}

export interface ExpenseFormInput {
    category: string;
    amount: string;
    spent_on: string;
    description: string;
}

export interface ExpenseFormErrors {
    category?: string;
    amount?: string;
    spent_on?: string;
    description?: string;
}

export function validateExpenseForm(
    input: ExpenseFormInput,
    messages: {
        categoryRequired: string;
        amountInvalid: string;
        dateInvalid: string;
        descriptionTooLong: string;
    },
): ExpenseFormErrors {
    const errors: ExpenseFormErrors = {};

    if (!EXPENSE_CATEGORIES.includes(input.category as ExpenseCategory)) {
        errors.category = messages.categoryRequired;
    }

    if (!isValidPositiveMoneyString(input.amount)) {
        errors.amount = messages.amountInvalid;
    }

    if (input.spent_on.trim().length > 0 && !DATE_RE.test(input.spent_on.trim())) {
        errors.spent_on = messages.dateInvalid;
    }

    if (input.description.trim().length > 1000) {
        errors.description = messages.descriptionTooLong;
    }

    return errors;
}

export function isValidDateRange(from: string, to: string): boolean {
    return DATE_RE.test(from) && DATE_RE.test(to) && from <= to;
}

export function formatMonthShort(monthIso: string): string {
    const match = monthIso.match(/^(\d{4})-(\d{2})/);
    if (!match) return monthIso;
    const year = Number(match[1]);
    const monthIndex = Number(match[2]) - 1;
    return new Intl.DateTimeFormat("en-US", {
        month: "short",
        timeZone: "UTC",
    }).format(new Date(Date.UTC(year, monthIndex, 1)));
}

/**
 * Fetches a paginated GMS backend list via `/api/proxy/*`, preserving both
 * items and pagination metadata.
 */
export async function fetchPaginatedViaProxy<T>(
    path: string,
    params: Record<string, string | number | undefined>,
    signal?: AbortSignal,
): Promise<PaginatedResult<T>> {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && String(value).trim().length > 0) {
            search.set(key, String(value));
        }
    }

    const queryString = search.toString();
    const normalizedPath = path.replace(/^\/+/, "");
    const url = `/api/proxy/${normalizedPath}${queryString ? `?${queryString}` : ""}`;

    const response = await fetch(url, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        signal,
    });

    let payload: unknown = null;
    try {
        payload = await response.json();
    } catch {
        payload = null;
    }

    if (!response.ok) {
        throw createApiErrorFromEnvelope(
            response.status,
            (payload as Partial<ApiErrorEnvelope> | null) ?? null,
        );
    }

    const envelope = payload as {
        data?: T[] | { items?: T[] };
        meta?: {
            page?: number;
            limit?: number;
            total?: number;
            totalPages?: number;
            total_pages?: number;
        };
    };

    const items = Array.isArray(envelope?.data)
        ? envelope.data
        : Array.isArray(envelope?.data?.items)
            ? envelope.data.items
            : [];

    const page = envelope?.meta?.page ?? Number(params.page ?? 1);
    const limit = envelope?.meta?.limit ?? Number(params.limit ?? 20);
    const total = envelope?.meta?.total ?? items.length;
    const totalPages =
        envelope?.meta?.totalPages ??
        envelope?.meta?.total_pages ??
        Math.max(1, Math.ceil(total / Math.max(1, limit)));

    return {
        items,
        pagination: { page, limit, total, totalPages },
    };
}