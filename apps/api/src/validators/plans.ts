import { z } from "zod";
import { paginationQuerySchema } from "@/validators/users-staff";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const listPlansQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  lang: z.enum(["en", "am", "om"]).optional(),
  sortBy: z.enum(["createdAt", "name", "price", "durationDays"]).default("price"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});

export const createPlanSchema = z.object({
  name: z.string().trim().min(2, "Plan name is required").max(120),
  durationDays: z
    .number()
    .int("Duration must be a whole number of days")
    .min(1, "Duration must be at least 1 day")
    .max(3650, "Duration cannot exceed 3650 days"),
  price: z
    .number()
    .min(0, "Price cannot be negative")
    .max(10_000_000, "Price exceeds maximum allowed"),
  description: z.string().trim().max(1000).nullable().optional(),
  benefits: z.array(z.string().trim().min(1).max(200)).max(30).optional().default([]),
  isActive: z.boolean().optional().default(true),
});

export const updatePlanSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    durationDays: z.number().int().min(1).max(3650).optional(),
    price: z.number().min(0).max(10_000_000).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    benefits: z.array(z.string().trim().min(1).max(200)).max(30).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export const upsertPlanTranslationSchema = z.object({
  name: z.string().trim().min(1, "Translated name is required").max(120),
  description: z.string().trim().max(1000).nullable().optional(),
});

export const planTranslationLangSchema = z.enum(["am", "om"]);

export const listOffersQuerySchema = paginationQuerySchema.extend({
  planId: z.string().trim().optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});

export const createSpecialOfferSchema = z
  .object({
    planId: z.string().trim().nullable().optional(),
    name: z.string().trim().min(2, "Offer name is required").max(120),
    discountPercent: z.number().gt(0).lte(100).nullable().optional(),
    discountAmount: z.number().gt(0).max(10_000_000).nullable().optional(),
    startsOn: z.string().regex(DATE_RE, "startsOn must be YYYY-MM-DD"),
    endsOn: z.string().regex(DATE_RE, "endsOn must be YYYY-MM-DD"),
    isActive: z.boolean().optional().default(true),
  })
  .refine(
    (data) =>
      (data.discountPercent != null) !== (data.discountAmount != null),
    {
      message: "Provide either discountPercent or discountAmount, not both",
    }
  )
  .refine((data) => data.endsOn >= data.startsOn, {
    message: "endsOn must be on or after startsOn",
    path: ["endsOn"],
  });

export const updateSpecialOfferSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    startsOn: z.string().regex(DATE_RE, "startsOn must be YYYY-MM-DD").optional(),
    endsOn: z.string().regex(DATE_RE, "endsOn must be YYYY-MM-DD").optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export type ListPlansQuery = z.infer<typeof listPlansQuerySchema>;
export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;
export type UpsertPlanTranslationInput = z.infer<typeof upsertPlanTranslationSchema>;
export type ListOffersQuery = z.infer<typeof listOffersQuerySchema>;
export type CreateSpecialOfferInput = z.infer<typeof createSpecialOfferSchema>;
export type UpdateSpecialOfferInput = z.infer<typeof updateSpecialOfferSchema>;
