import { z } from "zod";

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

const queryPositiveIdSchema = z.coerce
  .number()
  .int("ID must be a whole number")
  .min(1, "ID must be positive")
  .max(MAX_SAFE_ID, "ID exceeds safe integer range");

const positiveNumeric5_2 = z
  .number()
  .gt(0, "Value must be greater than 0")
  .max(999.99, "Value exceeds numeric(5,2) limit");

const positiveNumeric5_1 = z
  .number()
  .gt(0, "Value must be greater than 0")
  .max(9999.9, "Value exceeds numeric(5,1) limit");

export const createMeasurementSchema = z
  .object({
    measured_on: dateStringSchema.optional(),
    weight_kg: positiveNumeric5_2.nullable().optional(),
    height_cm: positiveNumeric5_1.nullable().optional(),
    chest_cm: positiveNumeric5_1.nullable().optional(),
    waist_cm: positiveNumeric5_1.nullable().optional(),
    arm_cm: positiveNumeric5_1.nullable().optional(),
    thigh_cm: positiveNumeric5_1.nullable().optional(),
    body_fat_pct: z
      .number()
      .min(2, "body_fat_pct must be between 2 and 70")
      .max(70, "body_fat_pct must be between 2 and 70")
      .nullable()
      .optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .refine(
    (data) =>
      data.weight_kg != null ||
      data.height_cm != null ||
      data.chest_cm != null ||
      data.waist_cm != null ||
      data.arm_cm != null ||
      data.thigh_cm != null ||
      data.body_fat_pct != null,
    {
      message: "At least one body measurement value must be provided",
      path: ["weight_kg"],
    }
  );

export const createAssessmentSchema = z.object({
  assessed_on: dateStringSchema.optional(),
  summary: z.string().trim().min(1, "Assessment summary is required").max(4000),
  goals: z.string().trim().max(2000).nullable().optional(),
  trainer_id: positiveIdSchema.optional(),
});

export const strengthProgressQuerySchema = z
  .object({
    exercise_id: queryPositiveIdSchema,
    from: dateStringSchema.optional(),
    to: dateStringSchema.optional(),
  })
  .refine((data) => !data.from || !data.to || data.to >= data.from, {
    message: "to date must be on or after from date",
    path: ["to"],
  });

export type CreateMeasurementInput = z.infer<typeof createMeasurementSchema>;
export type CreateAssessmentInput = z.infer<typeof createAssessmentSchema>;
export type StrengthProgressQuery = z.infer<typeof strengthProgressQuerySchema>;
