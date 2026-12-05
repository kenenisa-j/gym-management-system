import { z } from "zod";

const SMALLINT_MAX = 32767;
const INT32_MAX = 2_147_483_647;
const MAX_SAFE_ID = Number.MAX_SAFE_INTEGER;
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

const positiveIdSchema = z
  .number()
  .int("ID must be a whole number")
  .min(1, "ID must be positive")
  .max(MAX_SAFE_ID, "ID exceeds safe integer range");

const positiveSmallIntSchema = z
  .number()
  .int("Value must be a whole number")
  .min(1, "Value must be at least 1")
  .max(SMALLINT_MAX, `Value must not exceed ${SMALLINT_MAX}`);

const nonNegativeSmallIntSchema = z
  .number()
  .int("Value must be a whole number")
  .min(0, "Value cannot be negative")
  .max(SMALLINT_MAX, `Value must not exceed ${SMALLINT_MAX}`);

export const sessionClientIdSchema = z.uuid(
  "client_id must be a valid UUID"
);

export const sessionStatusSchema = z.enum([
  "in_progress",
  "completed",
  "abandoned",
]);

export const listMySessionsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    from: dateStringSchema.optional(),
    to: dateStringSchema.optional(),
  })
  .refine((data) => !data.from || !data.to || data.to >= data.from, {
    message: "to date must be on or after from date",
    path: ["to"],
  })
  .transform((data) => ({
    page: data.page,
    page_size: data.page_size ?? data.limit ?? 25,
    from: data.from,
    to: data.to,
  }));

export const listMemberSessionsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .transform((data) => ({
    page: data.page,
    page_size: data.page_size ?? data.limit ?? 25,
  }));

export const setLogInputSchema = z.object({
  client_id: z.uuid("Set client_id must be a valid UUID"),
  set_number: positiveSmallIntSchema,
  reps_done: nonNegativeSmallIntSchema,
  weight_kg: z
    .number()
    .min(0, "weight_kg cannot be negative")
    .max(9999.99, "weight_kg exceeds numeric(6,2) limit"),
  is_completed: z.boolean().optional().default(true),
  completed_at: z.iso.datetime({ offset: true }).optional(),
});

export const sessionExerciseInputSchema = z
  .object({
    exercise_id: positiveIdSchema,
    source_day_exercise_id: positiveIdSchema.nullable().optional(),
    position: positiveSmallIntSchema,
    exercise_name: z
      .string()
      .trim()
      .min(1, "exercise_name is required")
      .max(120),
    target_sets: positiveSmallIntSchema.nullable().optional(),
    target_reps: positiveSmallIntSchema.nullable().optional(),
    target_weight_kg: z
      .number()
      .min(0, "target_weight_kg cannot be negative")
      .max(9999.99, "target_weight_kg exceeds numeric(6,2) limit")
      .nullable()
      .optional(),
    rest_seconds: z
      .number()
      .int("rest_seconds must be a whole number")
      .min(0, "rest_seconds cannot be negative")
      .max(INT32_MAX)
      .nullable()
      .optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    sets: z
      .array(setLogInputSchema)
      .max(100, "Too many sets for a single exercise"),
  })
  .superRefine((exercise, ctx) => {
    const seenSetNumbers = new Set<number>();
    const seenClientIds = new Set<string>();

    for (let i = 0; i < exercise.sets.length; i++) {
      const s = exercise.sets[i];
      if (seenSetNumbers.has(s.set_number)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate set_number ${s.set_number} within exercise`,
          path: ["sets", i, "set_number"],
        });
      }
      seenSetNumbers.add(s.set_number);

      const cid = s.client_id.toLowerCase();
      if (seenClientIds.has(cid)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate set client_id ${s.client_id}`,
          path: ["sets", i, "client_id"],
        });
      }
      seenClientIds.add(cid);
    }
  });

export const upsertWorkoutSessionSchema = z
  .object({
    assignment_id: positiveIdSchema.nullable().optional(),
    day_id: positiveIdSchema.nullable().optional(),
    session_date: dateStringSchema.optional(),
    started_at: z.iso.datetime({ offset: true }),
    finished_at: z.iso.datetime({ offset: true }).nullable().optional(),
    status: sessionStatusSchema,
    notes: z.string().trim().max(2000).nullable().optional(),
    exercises: z
      .array(sessionExerciseInputSchema)
      .max(50, "Too many exercises in a session"),
  })
  .superRefine((session, ctx) => {
    if (session.status === "completed" && !session.finished_at) {
      ctx.addIssue({
        code: "custom",
        message: "finished_at is required when status is completed",
        path: ["finished_at"],
      });
    }

    if (session.finished_at) {
      const startMs = Date.parse(session.started_at);
      const finishMs = Date.parse(session.finished_at);
      if (finishMs < startMs) {
        ctx.addIssue({
          code: "custom",
          message: "finished_at must be on or after started_at",
          path: ["finished_at"],
        });
      }
    }

    const seenPositions = new Set<number>();
    const seenSetClientIds = new Set<string>();

    for (let i = 0; i < session.exercises.length; i++) {
      const ex = session.exercises[i];
      if (seenPositions.has(ex.position)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate exercise position ${ex.position} within session`,
          path: ["exercises", i, "position"],
        });
      }
      seenPositions.add(ex.position);

      for (let j = 0; j < ex.sets.length; j++) {
        const cid = ex.sets[j].client_id.toLowerCase();
        if (seenSetClientIds.has(cid)) {
          ctx.addIssue({
            code: "custom",
            message: `Duplicate set client_id ${ex.sets[j].client_id} across session`,
            path: ["exercises", i, "sets", j, "client_id"],
          });
        }
        seenSetClientIds.add(cid);
      }
    }
  });

export type ListMySessionsQuery = z.infer<typeof listMySessionsQuerySchema>;
export type ListMemberSessionsQuery = z.infer<
  typeof listMemberSessionsQuerySchema
>;
export type SetLogInput = z.infer<typeof setLogInputSchema>;
export type SessionExerciseInput = z.infer<typeof sessionExerciseInputSchema>;
export type UpsertWorkoutSessionInput = z.infer<
  typeof upsertWorkoutSessionSchema
>;
