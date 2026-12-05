import { z } from "zod";
import { formatDateOnly, getGymTodayDate } from "@/lib/utils/date";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(dateStr: string): boolean {
  if (!DATE_RE.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === dateStr
  );
}

const dateStringSchema = z
  .string()
  .refine(isValidCalendarDate, "Date must be a valid YYYY-MM-DD calendar date");

export const REPORT_NAMES = [
  "registrations",
  "memberships",
  "revenue",
  "payments",
  "expenses",
  "profit",
  "attendance",
  "trainer-performance",
  "workout-completion",
  "consistency",
  "measurement-changes",
] as const;

export const reportNameSchema = z.enum(REPORT_NAMES);
export const reportFormatSchema = z
  .enum(["json", "csv", "xlsx", "pdf"])
  .default("json");

export const runReportQuerySchema = z
  .object({
    from: dateStringSchema.optional(),
    to: dateStringSchema.optional(),
    format: reportFormatSchema,
  })
  .refine((data) => !data.from || !data.to || data.to >= data.from, {
    message: "to date must be on or after from date",
    path: ["to"],
  });

export function resolveReportDateRange(
  from?: string,
  to?: string,
  now = new Date()
): { from: string; to: string } {
  const todayStr = formatDateOnly(getGymTodayDate(now));
  const resolvedTo = to ?? todayStr;
  const resolvedFrom = from ?? `${resolvedTo.slice(0, 7)}-01`;
  return { from: resolvedFrom, to: resolvedTo };
}

export type ReportName = z.infer<typeof reportNameSchema>;
export type ReportFormat = z.infer<typeof reportFormatSchema>;
export type RunReportQuery = z.infer<typeof runReportQuerySchema>;
