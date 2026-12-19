import {
  formatDateInGymTimeZone,
  type DateFormatMode,
} from "@/lib/format/date";

export interface DateTextProps {
  value: string | Date | null | undefined;
  mode?: DateFormatMode;
  fallback?: string;
  className?: string;
}

export function DateText({
  value,
  mode = "date",
  fallback,
  className = "",
}: DateTextProps) {
  const formatted = formatDateInGymTimeZone(value, { mode, fallback });
  const isoString =
    value instanceof Date
      ? Number.isNaN(value.getTime())
        ? undefined
        : value.toISOString()
      : typeof value === "string" && value.trim().length > 0
        ? value.trim()
        : undefined;

  if (!isoString) {
    return <span className={`tabular-nums ${className}`}>{formatted}</span>;
  }

  return (
    <time dateTime={isoString} className={`tabular-nums ${className}`}>
      {formatted}
    </time>
  );
}
