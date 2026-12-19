import { en } from "@/messages/en";

export const GYM_TIME_ZONE = "Africa/Addis_Ababa";

export type DateFormatMode = "date" | "datetime" | "time";

export interface FormatDateOptions {
  mode?: DateFormatMode;
  fallback?: string;
  timeZone?: string;
}

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDateInput(value: string | Date): {
  date: Date;
  isDateOnly: boolean;
} | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : { date: value, isDateOnly: false };
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const dateOnlyMatch = DATE_ONLY_RE.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    // Anchor date-only strings at 09:00 UTC (12:00 EAT) so calendar dates never shift.
    const parsed = new Date(Date.UTC(year, month - 1, day, 9, 0, 0));
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      return null;
    }
    return { date: parsed, isDateOnly: true };
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return { date: parsed, isDateOnly: false };
}

/**
 * Formats ISO-8601 timestamps and YYYY-MM-DD dates in the gym's Africa/Addis_Ababa timezone.
 */
export function formatDateInGymTimeZone(
  value: string | Date | null | undefined,
  options: FormatDateOptions = {},
): string {
  const {
    mode = "date",
    fallback = en.ui.common.emptyValue,
    timeZone = GYM_TIME_ZONE,
  } = options;

  if (value === null || value === undefined) {
    return fallback;
  }

  const parsed = parseDateInput(value);
  if (!parsed) {
    return fallback;
  }

  const resolvedMode: DateFormatMode = parsed.isDateOnly ? "date" : mode;

  if (resolvedMode === "time") {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
    }).format(parsed.date);
  }

  if (resolvedMode === "datetime") {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(parsed.date);
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(parsed.date);
}
