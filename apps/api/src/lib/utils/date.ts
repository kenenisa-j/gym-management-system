export const GYM_TIMEZONE = "Africa/Addis_Ababa";

/**
 * Returns the current calendar date in Africa/Addis_Ababa as a UTC-midnight Date
 * suitable for PostgreSQL @db.Date columns.
 */
export function getGymTodayDate(now = new Date()): Date {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: GYM_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const dateStr = formatter.format(now); // YYYY-MM-DD
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export function parseDateOnly(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDaysToDate(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}
