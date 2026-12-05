import { describe, it, expect } from "vitest";
import {
  assignPlanSchema,
  createWorkoutPlanSchema,
  endAssignmentSchema,
  listAssignmentsQuerySchema,
  listWorkoutPlansQuerySchema,
  replaceWorkoutPlanSchema,
  updateAssignmentSchema,
} from "@/validators/workout-plans";

const validExercise = {
  exercise_id: 1,
  position: 1,
  sets: 3,
  target_reps: 8,
  target_reps_max: 12,
  rest_seconds: 90,
  target_weight_kg: 60.5,
  instructions: "Control the eccentric.",
};

const validPlanPayload = {
  name: "Upper / Lower Split",
  description: "4-day hypertrophy program",
  goal: "muscle_building" as const,
  difficulty: "intermediate" as const,
  duration_weeks: 8,
  days_per_week: 2,
  for_member_id: null,
  days: [
    {
      weekday: 1,
      title: "Upper Body",
      is_rest: false,
      exercises: [
        validExercise,
        {
          exercise_id: 2,
          position: 2,
          sets: 3,
          target_reps: 10,
        },
      ],
    },
    {
      weekday: 2,
      title: "Active Recovery",
      is_rest: true,
      notes: "Light walking",
      exercises: [],
    },
    {
      weekday: 4,
      title: "Lower Body",
      is_rest: false,
      exercises: [validExercise],
    },
  ],
};

describe("Workout Plans validators", () => {
  it("parses valid workout plan listing and creation/replacement payloads", () => {
    const query = listWorkoutPlansQuerySchema.parse({
      page: "2",
      limit: "15",
      q: "  Upper  ",
      goal: "strength",
      difficulty: "beginner",
      active: "true",
      trainer_id: "5",
      for_member_id: "12",
    });
    expect(query.page).toBe(2);
    expect(query.page_size).toBe(15);
    expect(query.q).toBe("Upper");
    expect(query.is_active).toBe(true);
    expect(query.trainer_id).toBe(5);
    expect(query.for_member_id).toBe(12);

    const created = createWorkoutPlanSchema.parse({
      ...validPlanPayload,
      trainer_id: 4,
    });
    expect(created.trainer_id).toBe(4);
    expect(created.days[0].exercises[1].rest_seconds).toBe(60);

    const replaced = replaceWorkoutPlanSchema.parse(validPlanPayload);
    expect(replaced.days).toHaveLength(3);
  });

  it("rejects invalid weekdays and duplicate weekdays within a plan", () => {
    expect(() =>
      createWorkoutPlanSchema.parse({
        ...validPlanPayload,
        days_per_week: 1,
        days: [{ weekday: 0, title: "Bad Day", exercises: [validExercise] }],
      })
    ).toThrow(/weekday/i);

    expect(() =>
      createWorkoutPlanSchema.parse({
        ...validPlanPayload,
        days_per_week: 1,
        days: [{ weekday: 8, title: "Bad Day", exercises: [validExercise] }],
      })
    ).toThrow(/weekday/i);

    expect(() =>
      createWorkoutPlanSchema.parse({
        ...validPlanPayload,
        days_per_week: 2,
        days: [
          { weekday: 1, title: "Day A", exercises: [validExercise] },
          { weekday: 1, title: "Day B", exercises: [validExercise] },
        ],
      })
    ).toThrow(/duplicate weekday/i);
  });

  it("rejects duplicate exercise positions, rest days with exercises, and empty non-rest days", () => {
    expect(() =>
      createWorkoutPlanSchema.parse({
        ...validPlanPayload,
        days_per_week: 1,
        days: [
          {
            weekday: 1,
            title: "Upper",
            exercises: [
              { ...validExercise, position: 1 },
              { ...validExercise, exercise_id: 2, position: 1 },
            ],
          },
        ],
      })
    ).toThrow(/duplicate exercise position/i);

    expect(() =>
      createWorkoutPlanSchema.parse({
        ...validPlanPayload,
        days_per_week: 1,
        days: [
          { weekday: 1, title: "Upper", exercises: [validExercise] },
          { weekday: 2, title: "Rest", is_rest: true, exercises: [validExercise] },
        ],
      })
    ).toThrow(/rest days must not contain exercises/i);

    expect(() =>
      createWorkoutPlanSchema.parse({
        ...validPlanPayload,
        days_per_week: 1,
        days: [{ weekday: 1, title: "Empty Training Day", is_rest: false, exercises: [] }],
      })
    ).toThrow(/at least one exercise/i);
  });

  it("rejects days_per_week mismatch against non-rest days", () => {
    expect(() =>
      createWorkoutPlanSchema.parse({
        ...validPlanPayload,
        days_per_week: 3, // validPlanPayload has 2 non-rest days and 1 rest day
      })
    ).toThrow(/days_per_week/i);
  });

  it("rejects invalid exercise values (sets, reps range, rest_seconds, target_weight_kg, IDs)", () => {
    expect(() =>
      createWorkoutPlanSchema.parse({
        ...validPlanPayload,
        days_per_week: 1,
        days: [
          {
            weekday: 1,
            title: "Bad Reps Range",
            exercises: [{ ...validExercise, target_reps: 12, target_reps_max: 8 }],
          },
        ],
      })
    ).toThrow(/target_reps_max/i);

    expect(() =>
      createWorkoutPlanSchema.parse({
        ...validPlanPayload,
        days_per_week: 1,
        days: [
          {
            weekday: 1,
            title: "Negative Weight",
            exercises: [{ ...validExercise, target_weight_kg: -5 }],
          },
        ],
      })
    ).toThrow(/target_weight_kg/i);

    expect(() =>
      createWorkoutPlanSchema.parse({
        ...validPlanPayload,
        days_per_week: 1,
        days: [
          {
            weekday: 1,
            title: "Zero Sets",
            exercises: [{ ...validExercise, sets: 0, rest_seconds: -1 }],
          },
        ],
      })
    ).toThrow();
  });

  it("validates assignment listing, creation, updates, ending, duplicate member IDs, date ranges, and optional trainer_id", () => {
    const listQuery = listAssignmentsQuerySchema.parse({
      member_id: "10",
      plan_id: "3",
      status: "active",
      trainer_id: "2",
      start_date_from: "2026-11-01",
      start_date_to: "2026-11-30",
    });
    expect(listQuery.page_size).toBe(25);
    expect(listQuery.status).toBe("active");

    expect(() =>
      listAssignmentsQuerySchema.parse({
        start_date_from: "2026-12-10",
        start_date_to: "2026-12-01",
      })
    ).toThrow(/start_date_to/i);

    const assigned = assignPlanSchema.parse({
      plan_id: 3,
      member_ids: [10, 11],
      start_date: "2026-12-01",
      end_date: "2027-01-31",
      trainer_id: 2,
    });
    expect(assigned.member_ids).toEqual([10, 11]);
    expect(assigned.trainer_id).toBe(2);

    // Duplicate member_ids rejected
    expect(() =>
      assignPlanSchema.parse({
        plan_id: 3,
        member_ids: [10, 10],
        start_date: "2026-12-01",
      })
    ).toThrow(/duplicates/i);

    // Invalid date range & invalid calendar date rejected
    expect(() =>
      assignPlanSchema.parse({
        plan_id: 3,
        member_ids: [10],
        start_date: "2026-12-15",
        end_date: "2026-12-01",
      })
    ).toThrow(/end_date/i);

    expect(() =>
      assignPlanSchema.parse({
        plan_id: 3,
        member_ids: [10],
        start_date: "2026-02-30",
      })
    ).toThrow();

    // Invalid optional trainer_id rejected
    expect(() =>
      assignPlanSchema.parse({
        plan_id: 3,
        member_ids: [10],
        start_date: "2026-12-01",
        trainer_id: 0,
      })
    ).toThrow();

    expect(() =>
      createWorkoutPlanSchema.parse({
        ...validPlanPayload,
        trainer_id: -1,
      })
    ).toThrow();

    // Assignment update & end validation
    expect(() => updateAssignmentSchema.parse({})).toThrow(/at least one field/i);
    expect(() =>
      updateAssignmentSchema.parse({
        start_date: "2026-12-20",
        end_date: "2026-12-10",
      })
    ).toThrow(/end_date/i);

    const validUpdate = updateAssignmentSchema.parse({ end_date: null });
    expect(validUpdate.end_date).toBeNull();

    expect(() => endAssignmentSchema.parse({ end_reason: " " })).toThrow();
    expect(
      endAssignmentSchema.parse({ end_reason: "Member switched to strength block" })
        .end_reason
    ).toBe("Member switched to strength block");
  });
});
