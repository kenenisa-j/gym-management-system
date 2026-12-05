import { describe, it, expect } from "vitest";
import { parseDateOnly } from "@/lib/utils/date";
import { computeConsistencySummary } from "@/services/progress.service";

describe("Progress consistency calculation", () => {
  it("returns 12 weekly buckets and missed_days_last_30 = 0 when there is no active assignment", () => {
    const summary = computeConsistencySummary({
      gymToday: parseDateOnly("2026-12-02"), // Wednesday
      completedSessionDates: [
        parseDateOnly("2026-12-01"),
        parseDateOnly("2026-11-24"),
      ],
      totalCompleted: 5,
      lastWorkoutDate: parseDateOnly("2026-12-01"),
      activePlan: null,
    });

    expect(summary.weekly).toHaveLength(12);
    expect(summary.weekly[11]).toEqual({
      week_start: "2026-11-30",
      planned: 0,
      completed: 1,
    });
    expect(summary.total_completed).toBe(5);
    expect(summary.last_workout_date).toBe("2026-12-01");
    expect(summary.missed_days_last_30).toBe(0);
  });

  it("counts missed_days_last_30 strictly from non-rest scheduled workout_days within assignment dates", () => {
    // gymToday = Wednesday 2026-12-02
    // Assignment started Monday 2026-11-23, scheduled Mon (1) & Wed (3), Tue (2) is rest.
    // Scheduled dates in [2026-11-23 .. 2026-12-02]:
    //   2026-11-23 (Mon), 2026-11-25 (Wed), 2026-11-30 (Mon), 2026-12-02 (Wed) => 4 scheduled days.
    // Completed: 2026-11-23 (Mon) and 2026-11-24 (Tue/rest day).
    // Missed scheduled days: 2026-11-25, 2026-11-30, 2026-12-02 => 3 missed.
    const summary = computeConsistencySummary({
      gymToday: parseDateOnly("2026-12-02"),
      completedSessionDates: [
        parseDateOnly("2026-11-23"),
        parseDateOnly("2026-11-24"),
      ],
      totalCompleted: 2,
      lastWorkoutDate: parseDateOnly("2026-11-24"),
      activePlan: {
        start_date: parseDateOnly("2026-11-23"),
        end_date: null,
        days_per_week: 2,
        scheduled_weekdays: [1, 3],
      },
    });

    expect(summary.missed_days_last_30).toBe(3);
    expect(summary.weekly[10]).toEqual({
      week_start: "2026-11-23",
      planned: 2,
      completed: 2,
    });
    expect(summary.weekly[11]).toEqual({
      week_start: "2026-11-30",
      planned: 2,
      completed: 0,
    });
  });
});
