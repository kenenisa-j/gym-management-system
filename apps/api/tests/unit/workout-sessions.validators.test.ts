import { describe, it, expect } from "vitest";
import {
  listMemberSessionsQuerySchema,
  listMySessionsQuerySchema,
  sessionClientIdSchema,
  upsertWorkoutSessionSchema,
} from "@/validators/workout-sessions";

const validSet1 = {
  client_id: "0b6c2a8e-3f0e-4c64-9d0c-6a0b0f3c1a01",
  set_number: 1,
  reps_done: 10,
  weight_kg: 60.0,
  is_completed: true,
  completed_at: "2026-11-20T06:05:00Z",
};

const validExercise1 = {
  exercise_id: 1,
  source_day_exercise_id: 5,
  position: 1,
  exercise_name: "Bench Press",
  target_sets: 3,
  target_reps: 10,
  target_weight_kg: 60,
  rest_seconds: 90,
  sets: [validSet1],
};

describe("Workout Sessions validators", () => {
  it("validates query filters, pagination, and session client_id UUID", () => {
    const myQuery = listMySessionsQuerySchema.parse({
      page: "2",
      limit: "15",
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(myQuery.page).toBe(2);
    expect(myQuery.page_size).toBe(15);

    expect(() =>
      listMySessionsQuerySchema.parse({
        from: "2026-11-15",
        to: "2026-11-01",
      })
    ).toThrow(/to date/i);

    expect(() =>
      listMySessionsQuerySchema.parse({ from: "2026-02-30" })
    ).toThrow();

    const memberQuery = listMemberSessionsQuerySchema.parse({});
    expect(memberQuery.page).toBe(1);
    expect(memberQuery.page_size).toBe(25);

    expect(
      sessionClientIdSchema.parse("5e9a1c47-0d19-4a56-8a1e-2c6f4b7d9e02")
    ).toBe("5e9a1c47-0d19-4a56-8a1e-2c6f4b7d9e02");
    expect(() => sessionClientIdSchema.parse("not-a-uuid")).toThrow();
  });

  it("validates completed and in-progress workout session payloads", () => {
    const completed = upsertWorkoutSessionSchema.parse({
      assignment_id: 12,
      day_id: 5,
      session_date: "2026-11-20",
      started_at: "2026-11-20T06:00:00Z",
      finished_at: "2026-11-20T06:48:00Z",
      status: "completed",
      exercises: [validExercise1],
    });
    expect(completed.status).toBe("completed");

    const inProgress = upsertWorkoutSessionSchema.parse({
      started_at: "2026-11-20T06:00:00+03:00",
      status: "in_progress",
      exercises: [{ ...validExercise1, sets: [] }],
    });
    expect(inProgress.status).toBe("in_progress");
  });

  it("rejects completed sessions without finished_at and finished_at before started_at", () => {
    expect(() =>
      upsertWorkoutSessionSchema.parse({
        started_at: "2026-11-20T06:00:00Z",
        status: "completed",
        exercises: [validExercise1],
      })
    ).toThrow(/finished_at is required/i);

    expect(() =>
      upsertWorkoutSessionSchema.parse({
        started_at: "2026-11-20T06:48:00Z",
        finished_at: "2026-11-20T06:00:00Z",
        status: "completed",
        exercises: [validExercise1],
      })
    ).toThrow(/finished_at must be on or after started_at/i);
  });

  it("rejects duplicate exercise positions, duplicate set numbers, duplicate set client_ids, and negative values", () => {
    expect(() =>
      upsertWorkoutSessionSchema.parse({
        started_at: "2026-11-20T06:00:00Z",
        status: "in_progress",
        exercises: [
          validExercise1,
          {
            ...validExercise1,
            exercise_id: 2,
            sets: [
              {
                ...validSet1,
                client_id: "5e9a1c47-0d19-4a56-8a1e-2c6f4b7d9e02",
              },
            ],
          },
        ],
      })
    ).toThrow(/duplicate exercise position/i);

    expect(() =>
      upsertWorkoutSessionSchema.parse({
        started_at: "2026-11-20T06:00:00Z",
        status: "in_progress",
        exercises: [
          {
            ...validExercise1,
            sets: [
              validSet1,
              {
                ...validSet1,
                client_id: "5e9a1c47-0d19-4a56-8a1e-2c6f4b7d9e02",
              },
            ],
          },
        ],
      })
    ).toThrow(/duplicate set_number/i);

    expect(() =>
      upsertWorkoutSessionSchema.parse({
        started_at: "2026-11-20T06:00:00Z",
        status: "in_progress",
        exercises: [
          {
            ...validExercise1,
            sets: [
              validSet1,
              {
                ...validSet1,
                set_number: 2,
              },
            ],
          },
        ],
      })
    ).toThrow(/duplicate set client_id/i);

    expect(() =>
      upsertWorkoutSessionSchema.parse({
        started_at: "2026-11-20T06:00:00Z",
        status: "in_progress",
        exercises: [
          {
            ...validExercise1,
            sets: [{ ...validSet1, reps_done: -1, weight_kg: -5 }],
          },
        ],
      })
    ).toThrow();
  });
});
