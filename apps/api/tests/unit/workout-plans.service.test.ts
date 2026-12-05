import { describe, it, expect } from "vitest";
import { AuthContext } from "@/lib/auth/guards";
import {
  assertAssignmentTransition,
  buildDayExerciseSyncPlan,
  getGymIsoWeekday,
  resolvePlanLanguage,
} from "@/services/workout-plans.service";

const baseActor: AuthContext = {
  userId: BigInt(1),
  role: "trainer",
  permissions: new Set(["workout_plans.manage"]),
  fullName: "Test Trainer",
  preferredLanguage: "en",
};

describe("Workout Plans service helpers", () => {
  it("resolves caller language with explicit override and English fallback", () => {
    expect(resolvePlanLanguage("am", baseActor)).toBe("am");
    expect(
      resolvePlanLanguage(undefined, { ...baseActor, preferredLanguage: "om" })
    ).toBe("om");
    expect(
      resolvePlanLanguage(undefined, { ...baseActor, preferredLanguage: "fr" })
    ).toBe("en");
  });

  it("preserves existing workout_day_exercises IDs when updating or reordering", () => {
    const existing = [
      { id: BigInt(101), exercise_id: BigInt(1), position: 1 },
      { id: BigInt(102), exercise_id: BigInt(2), position: 2 },
      { id: BigInt(103), exercise_id: BigInt(3), position: 3 },
    ];

    const incoming = [
      {
        exercise_id: 2,
        position: 1,
        sets: 4,
        target_reps: 8,
        rest_seconds: 90,
      },
      {
        exercise_id: 1,
        position: 2,
        sets: 3,
        target_reps: 10,
        rest_seconds: 60,
      },
      {
        exercise_id: 4,
        position: 3,
        sets: 3,
        target_reps: 12,
        rest_seconds: 45,
      },
    ];

    const plan = buildDayExerciseSyncPlan(existing, incoming);
    expect(plan.toDeleteIds).toEqual([BigInt(103)]);
    expect(plan.toUpdate.map((u) => [u.id, u.input.position])).toEqual([
      [BigInt(102), 1],
      [BigInt(101), 2],
    ]);
    expect(plan.toCreate).toHaveLength(1);
    expect(plan.toCreate[0].exercise_id).toBe(4);
  });

  it("matches duplicate exercise_ids within a day without reusing the same row ID", () => {
    const existing = [
      { id: BigInt(201), exercise_id: BigInt(5), position: 1 },
      { id: BigInt(202), exercise_id: BigInt(5), position: 2 },
    ];
    const incoming = [
      { exercise_id: 5, position: 1, sets: 3, target_reps: 10, rest_seconds: 60 },
      { exercise_id: 5, position: 2, sets: 2, target_reps: 15, rest_seconds: 45 },
    ];

    const plan = buildDayExerciseSyncPlan(existing, incoming);
    expect(plan.toDeleteIds).toEqual([]);
    expect(plan.toCreate).toEqual([]);
    expect(plan.toUpdate.map((u) => u.id)).toEqual([BigInt(201), BigInt(202)]);
  });
});


describe("Workout Plan Assignment transition rules", () => {
  it("allows valid active and paused transitions", () => {
    expect(() => assertAssignmentTransition("active", "pause")).not.toThrow();
    expect(() => assertAssignmentTransition("active", "update")).not.toThrow();
    expect(() => assertAssignmentTransition("active", "end")).not.toThrow();
    expect(() => assertAssignmentTransition("paused", "resume")).not.toThrow();
    expect(() => assertAssignmentTransition("paused", "update")).not.toThrow();
    expect(() => assertAssignmentTransition("paused", "end")).not.toThrow();
  });

  it("rejects invalid transitions and any mutation on ended assignments", () => {
    expect(() => assertAssignmentTransition("paused", "pause")).toThrow(
      /only active assignments can be paused/i
    );
    expect(() => assertAssignmentTransition("active", "resume")).toThrow(
      /only paused assignments can be resumed/i
    );

    for (const action of ["update", "pause", "resume", "end"] as const) {
      expect(() => assertAssignmentTransition("ended", action)).toThrow(
        /ended assignments cannot be modified/i
      );
    }
  });
});


describe("Gym Addis Ababa ISO weekday calculation", () => {
  it("computes ISO weekday (1=Mon .. 7=Sun) in Africa/Addis_Ababa timezone", () => {
    // 2026-12-06T22:00:00Z is 2026-12-07T01:00:00+03:00 (Monday in Addis Ababa)
    const addisMonday = new Date("2026-12-06T22:00:00.000Z");
    expect(getGymIsoWeekday(addisMonday)).toBe(1);

    // 2026-12-06T12:00:00Z is 2026-12-06T15:00:00+03:00 (Sunday in Addis Ababa)
    const addisSunday = new Date("2026-12-06T12:00:00.000Z");
    expect(getGymIsoWeekday(addisSunday)).toBe(7);
  });
});
