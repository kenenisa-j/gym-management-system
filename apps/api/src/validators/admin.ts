import { z } from "zod";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

export const updateSettingsSchema = z
  .object({
    gym_name: z.string().trim().min(1).max(200).optional(),
    logo_url: z.string().trim().url().nullable().optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    email: z.string().trim().email().nullable().optional(),
    address: z.string().trim().max(500).nullable().optional(),
    currency: z
      .literal("ETB", {
        error: "currency is read-only and must be ETB",
      })
      .optional(),
    timezone: z
      .literal("Africa/Addis_Ababa", {
        error: "timezone is read-only and must be Africa/Addis_Ababa",
      })
      .optional(),
    default_language: z.enum(["en", "am", "om"]).optional(),
    capacity: z.number().int().positive().nullable().optional(),
    opening_time: z
      .string()
      .regex(TIME_RE, "opening_time must be HH:MM or HH:MM:SS")
      .optional(),
    closing_time: z
      .string()
      .regex(TIME_RE, "closing_time must be HH:MM or HH:MM:SS")
      .optional(),
    grace_days: z.number().int().min(0).max(365).optional(),
    auto_close_open_visits: z.boolean().optional(),
    busy_quiet_below_pct: z.number().int().min(1).max(99).optional(),
    busy_busy_above_pct: z.number().int().min(1).max(100).optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "At least one setting field must be provided",
  });

export const listAuditLogsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    page_size: z.coerce.number().int().min(1).max(100).optional(),
    entity_type: z.string().trim().min(1).max(100).optional(),
    entity_id: z.string().trim().min(1).max(100).optional(),
    actor_id: z
      .string()
      .trim()
      .regex(/^\d+$/, "actor_id must be a positive integer")
      .optional(),
    from: z.string().regex(DATE_RE, "from must be YYYY-MM-DD").optional(),
    to: z.string().regex(DATE_RE, "to must be YYYY-MM-DD").optional(),
  })
  .refine((d) => !d.from || !d.to || d.from <= d.to, {
    message: "from date must be on or before to date",
    path: ["from"],
  })
  .transform((d) => ({
    page: d.page,
    limit: d.limit ?? d.page_size ?? 20,
    entityType: d.entity_type,
    entityId: d.entity_id,
    actorId: d.actor_id,
    from: d.from,
    to: d.to,
  }));

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;
