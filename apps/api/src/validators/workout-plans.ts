import { z } from "zod";
import { difficultyLevelSchema } from "@/validators/exercises";

const SMALLINT_MAX = 32767;
const INT32_MAX = 2_147_483_647;
const MAX_SAFE_ID = Number.MAX_SAFE_INTEGER;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(dateStr: string): boolean {
  if (!DATE_RE.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === dateStr;
}

const dateStringSchema = z
  .string()
  .refine(isValidCalendarDate, "Date must be a valid YYYY-MM-DD calendar date");

export const positiveIdSchema = z
  .number()
  .int("ID must be a whole number")
  .min(1, "ID must be positive")
  .max(MAX_SAFE_ID, "ID exceeds safe integer range");

const queryPositiveIdSchema = z.coerce
  .number()
  .int("ID must be a whole number")
  .min(1, "ID must be positive")
  .max(MAX_SAFE_ID, "ID exceeds safe integer range");

const positiveSmallIntSchema = z
  .number()
  .int("Value must be a whole number")
  .min(1, "Value must be at least 1")
  .max(SMALLINT_MAX, `Value must not exceed ${SMALLINT_MAX}`);

export const fitnessGoalSchema = z.enum([
  "muscle_building",
  "weight_loss",
  "strength",
  "general_fitness",
  "endurance",
  "body_recomposition",
]);

export const assignmentStatusSchema = z.enum(["active", "paused", "ended"]);

// =====================================================================
// A. Workout plan listing
// =====================================================================

export const listWorkoutPlansQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    q: z.string().trim().max(120).optional(),
    goal: fitnessGoalSchema.optional(),
    difficulty: difficultyLevelSchema.optional(),
    active: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
    is_active: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
    trainer_id: queryPositiveIdSchema.optional(),
    for_member_id: queryPositiveIdSchema.optional(),
  })
  .transform((data) => ({
    page: data.page,
    page_size: data.page_size ?? data.limit ?? 25,
    q: data.q,
    goal: data.goal,
    difficulty: data.difficulty,
    is_active: data.is_active ?? data.active,
    trainer_id: data.trainer_id,
    for_member_id: data.for_member_id,
  }));

// =====================================================================
// B, C, D. Workout plan creation / replacement with nested days & exercises
// =====================================================================

export const workoutDayExerciseSchema = z
  .object({
    exercise_id: positiveIdSchema,
    position: positiveSmallIntSchema,
    sets: positiveSmallIntSchema,
    target_reps: positiveSmallIntSchema,
    target_reps_max: positiveSmallIntSchema.nullable().optional(),
    rest_seconds: z
      .number()
      .int("rest_seconds must be a whole number")
      .min(0, "rest_seconds cannot be negative")
      .max(INT32_MAX)
      .optional()
      .default(60),
    target_weight_kg: z
      .number()
      .min(0, "target_weight_kg cannot be negative")
      .max(9999.99, "target_weight_kg exceeds numeric(6,2) limit")
      .nullable()
      .optional(),
    instructions: z.string().trim().max(2000).nullable().optional(),
  })
  .refine(
    (data) =>
      data.target_reps_max === undefined ||
      data.target_reps_max === null ||
      data.target_reps_max >= data.target_reps,
    {
      message: "target_reps_max must be greater than or equal to target_reps",
      path: ["target_reps_max"],
    }
  );

export const workoutDaySchema = z
  .object({
    weekday: z
      .number()
      .int("weekday must be a whole number")
      .min(1, "weekday must be between 1 and 7")
      .max(7, "weekday must be between 1 and 7"),
    title: z.string().trim().min(1, "Day title is required").max(120),
    is_rest: z.boolean().optional().default(false),
    notes: z.string().trim().max(1000).nullable().optional(),
    exercises: z
      .array(workoutDayExerciseSchema)
      .max(50, "Too many exercises in a single day")
      .optional()
      .default([]),
  })
  .superRefine((day, ctx) => {
    if (day.is_rest && day.exercises.length > 0) {
      ctx.addIssue({
        code: "custom",
        message: "Rest days must not contain exercises",
        path: ["exercises"],
      });
    }
    if (!day.is_rest && day.exercises.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "Non-rest days must contain at least one exercise",
        path: ["exercises"],
      });
    }

    const seenPositions = new Set<number>();
    for (let i = 0; i < day.exercises.length; i++) {
      const pos = day.exercises[i].position;
      if (seenPositions.has(pos)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate exercise position ${pos} within day`,
          path: ["exercises", i, "position"],
        });
      }
      seenPositions.add(pos);
    }
  });

export const createWorkoutPlanSchema = z
  .object({
    name: z.string().trim().min(2, "Plan name is required").max(120),
    description: z.string().trim().max(2000).nullable().optional(),
    goal: fitnessGoalSchema,
    difficulty: difficultyLevelSchema,
    duration_weeks: positiveSmallIntSchema.nullable().optional(),
    days_per_week: z
      .number()
      .int("days_per_week must be a whole number")
      .min(1, "days_per_week must be between 1 and 7")
      .max(7, "days_per_week must be between 1 and 7"),
    for_member_id: positiveIdSchema.nullable().optional(),
    trainer_id: positiveIdSchema.optional(),
    days: z
      .array(workoutDaySchema)
      .min(1, "At least one workout day is required")
      .max(7, "A plan cannot have more than 7 days"),
  })
  .superRefine((plan, ctx) => {
    const seenWeekdays = new Set<number>();
    for (let i = 0; i < plan.days.length; i++) {
      const wd = plan.days[i].weekday;
      if (seenWeekdays.has(wd)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate weekday ${wd} within plan`,
          path: ["days", i, "weekday"],
        });
      }
      seenWeekdays.add(wd);
    }

    const nonRestDaysCount = plan.days.filter((d) => !d.is_rest).length;
    if (nonRestDaysCount !== plan.days_per_week) {
      ctx.addIssue({
        code: "custom",
        message: `days_per_week (${plan.days_per_week}) must match the number of non-rest days (${nonRestDaysCount})`,
        path: ["days_per_week"],
      });
    }
  });

export const replaceWorkoutPlanSchema = createWorkoutPlanSchema;

// =====================================================================
// E. Assignment listing
// =====================================================================

export const listAssignmentsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    member_id: queryPositiveIdSchema.optional(),
    plan_id: queryPositiveIdSchema.optional(),
    status: assignmentStatusSchema.optional(),
    trainer_id: queryPositiveIdSchema.optional(),
    start_date_from: dateStringSchema.optional(),
    start_date_to: dateStringSchema.optional(),
  })
  .refine(
    (data) =>
      !data.start_date_from ||
      !data.start_date_to ||
      data.start_date_to >= data.start_date_from,
    {
      message: "start_date_to must be on or after start_date_from",
      path: ["start_date_to"],
    }
  )
  .transform((data) => ({
    page: data.page,
    page_size: data.page_size ?? data.limit ?? 25,
    member_id: data.member_id,
    plan_id: data.plan_id,
    status: data.status,
    trainer_id: data.trainer_id,
    start_date_from: data.start_date_from,
    start_date_to: data.start_date_to,
  }));

// =====================================================================
// F. Assignment creation
// =====================================================================

export const assignPlanSchema = z
  .object({
    plan_id: positiveIdSchema,
    member_ids: z
      .array(positiveIdSchema)
      .min(1, "At least one member_id is required")
      .max(100, "Cannot assign to more than 100 members at once")
      .refine((ids) => new Set(ids).size === ids.length, {
        message: "member_ids must not contain duplicates",
      }),
    start_date: dateStringSchema,
    end_date: dateStringSchema.nullable().optional(),
    trainer_id: positiveIdSchema.optional(),
  })
  .refine(
    (data) => !data.end_date || data.end_date >= data.start_date,
    {
      message: "end_date must be on or after start_date",
      path: ["end_date"],
    }
  );

// =====================================================================
// G. Assignment updates
// =====================================================================

export const updateAssignmentSchema = z
  .object({
    start_date: dateStringSchema.optional(),
    end_date: dateStringSchema.nullable().optional(),
  })
  .refine(
    (data) => data.start_date !== undefined || data.end_date !== undefined,
    {
      message: "At least one field must be provided for update",
    }
  )
  .refine(
    (data) =>
      !data.start_date || !data.end_date || data.end_date >= data.start_date,
    {
      message: "end_date must be on or after start_date",
      path: ["end_date"],
    }
  );

// =====================================================================
// H. Assignment ending
// =====================================================================

export const endAssignmentSchema = z.object({
  end_reason: z.string().trim().min(2, "End reason is required").max(500),
});

export type ListWorkoutPlansQuery = z.infer<typeof listWorkoutPlansQuerySchema>;
export type WorkoutDayExerciseInput = z.infer<typeof workoutDayExerciseSchema>;
export type WorkoutDayInput = z.infer<typeof workoutDaySchema>;
export type CreateWorkoutPlanInput = z.infer<typeof createWorkoutPlanSchema>;
export type ReplaceWorkoutPlanInput = z.infer<typeof replaceWorkoutPlanSchema>;
export type ListAssignmentsQuery = z.infer<typeof listAssignmentsQuerySchema>;
export type AssignPlanInput = z.infer<typeof assignPlanSchema>;
export type UpdateAssignmentInput = z.infer<typeof updateAssignmentSchema>;
export type EndAssignmentInput = z.infer<typeof endAssignmentSchema>;
