import { z } from "zod";

const SMALLINT_MAX = 32767;

export const smallIntIdSchema = z
  .number()
  .int("ID must be a whole number")
  .min(1, "ID must be positive")
  .max(SMALLINT_MAX, `ID must not exceed ${SMALLINT_MAX}`);

const querySmallIntIdSchema = z.coerce
  .number()
  .int("ID must be a whole number")
  .min(1, "ID must be positive")
  .max(SMALLINT_MAX, `ID must not exceed ${SMALLINT_MAX}`);

export const exerciseTypeSchema = z.enum(["strength", "cardio", "mobility"]);
export const difficultyLevelSchema = z.enum([
  "beginner",
  "intermediate",
  "advanced",
]);
export const translationLangSchema = z.enum(["am", "om"]);

function hasUniqueIds(ids: number[]): boolean {
  return new Set(ids).size === ids.length;
}

export const listExercisesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    q: z.string().trim().max(120).optional(),
    muscle_id: querySmallIntIdSchema.optional(),
    equipment_id: querySmallIntIdSchema.optional(),
    difficulty: difficultyLevelSchema.optional(),
    exercise_type: exerciseTypeSchema.optional(),
    active: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
    lang: z.enum(["en", "am", "om"]).optional(),
  })
  .transform((data) => ({
    ...data,
    page_size: data.page_size ?? data.limit ?? 25,
  }));

export const createExerciseSchema = z
  .object({
    name: z.string().trim().min(2, "Exercise name is required").max(120),
    primary_muscle_id: smallIntIdSchema,
    secondary_muscle_ids: z
      .array(smallIntIdSchema)
      .max(20, "Too many secondary muscles")
      .refine(hasUniqueIds, {
        message: "secondary_muscle_ids must not contain duplicates",
      })
      .optional()
      .default([]),
    equipment_id: smallIntIdSchema,
    exercise_type: exerciseTypeSchema.optional().default("strength"),
    difficulty: difficultyLevelSchema.optional().default("beginner"),
    instructions: z.string().trim().max(2000).nullable().optional(),
    is_active: z.boolean().optional().default(true),
  })
  .refine(
    (data) => !data.secondary_muscle_ids.includes(data.primary_muscle_id),
    {
      message: "primary_muscle_id cannot also appear in secondary_muscle_ids",
      path: ["secondary_muscle_ids"],
    }
  );

export const updateExerciseSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    primary_muscle_id: smallIntIdSchema.optional(),
    secondary_muscle_ids: z
      .array(smallIntIdSchema)
      .max(20, "Too many secondary muscles")
      .refine(hasUniqueIds, {
        message: "secondary_muscle_ids must not contain duplicates",
      })
      .optional(),
    equipment_id: smallIntIdSchema.optional(),
    exercise_type: exerciseTypeSchema.optional(),
    difficulty: difficultyLevelSchema.optional(),
    instructions: z.string().trim().max(2000).nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  })
  .refine(
    (data) =>
      data.primary_muscle_id === undefined ||
      data.secondary_muscle_ids === undefined ||
      !data.secondary_muscle_ids.includes(data.primary_muscle_id),
    {
      message: "primary_muscle_id cannot also appear in secondary_muscle_ids",
      path: ["secondary_muscle_ids"],
    }
  );

export const upsertExerciseTranslationSchema = z.object({
  name: z.string().trim().min(1, "Translated name is required").max(120),
  instructions: z.string().trim().max(2000).nullable().optional(),
});

export const upsertNamedTranslationSchema = z.object({
  name: z.string().trim().min(1, "Translated name is required").max(120),
});

export type ListExercisesQuery = z.infer<typeof listExercisesQuerySchema>;
export type CreateExerciseInput = z.infer<typeof createExerciseSchema>;
export type UpdateExerciseInput = z.infer<typeof updateExerciseSchema>;
export type UpsertExerciseTranslationInput = z.infer<
  typeof upsertExerciseTranslationSchema
>;
export type UpsertNamedTranslationInput = z.infer<
  typeof upsertNamedTranslationSchema
>;
