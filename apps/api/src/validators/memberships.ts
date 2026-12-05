import { z } from "zod";
import { paginationQuerySchema } from "@/validators/users-staff";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const listMembershipsQuerySchema = paginationQuerySchema.extend({
  memberId: z.string().trim().optional(),
  planId: z.string().trim().optional(),
  status: z
    .enum(["active", "upcoming", "expired", "frozen", "cancelled"])
    .optional(),
  sortBy: z.enum(["startDate", "endDate", "createdAt"]).default("startDate"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const assignMembershipSchema = z
  .object({
    memberId: z.string().trim().min(1, "memberId is required"),
    planId: z.string().trim().min(1, "planId is required"),
    offerId: z.string().trim().nullable().optional(),
    startDate: z.string().regex(DATE_RE, "startDate must be YYYY-MM-DD").optional(),
    endDate: z.string().regex(DATE_RE, "endDate must be YYYY-MM-DD").optional(),
    priceOverride: z.number().min(0).max(10_000_000).optional(),
  })
  .refine(
    (data) =>
      !data.startDate || !data.endDate || data.endDate >= data.startDate,
    {
      message: "endDate must be on or after startDate",
      path: ["endDate"],
    }
  );

export const renewMembershipSchema = z.object({
  planId: z.string().trim().optional(),
  offerId: z.string().trim().nullable().optional(),
  startDate: z.string().regex(DATE_RE, "startDate must be YYYY-MM-DD").optional(),
  priceOverride: z.number().min(0).max(10_000_000).optional(),
});

export const extendMembershipSchema = z.object({
  extraDays: z
    .number()
    .int("extraDays must be a whole number")
    .min(1, "extraDays must be at least 1")
    .max(3650, "extraDays cannot exceed 3650"),
  reason: z.string().trim().min(2, "Reason is required").max(255),
});

export const cancelMembershipSchema = z.object({
  reason: z.string().trim().min(2, "Cancellation reason is required").max(255),
});

export const freezeMembershipSchema = z
  .object({
    freezeStart: z
      .string()
      .regex(DATE_RE, "freezeStart must be YYYY-MM-DD")
      .optional(),
    freezeEnd: z
      .string()
      .regex(DATE_RE, "freezeEnd must be YYYY-MM-DD")
      .nullable()
      .optional(),
    reason: z.string().trim().min(2, "Freeze reason is required").max(255),
  })
  .refine(
    (data) =>
      !data.freezeStart || !data.freezeEnd || data.freezeEnd >= data.freezeStart,
    {
      message: "freezeEnd must be on or after freezeStart",
      path: ["freezeEnd"],
    }
  );

export const unfreezeMembershipSchema = z.object({
  unfreezeDate: z
    .string()
    .regex(DATE_RE, "unfreezeDate must be YYYY-MM-DD")
    .optional(),
});

export type ListMembershipsQuery = z.infer<typeof listMembershipsQuerySchema>;
export type AssignMembershipInput = z.infer<typeof assignMembershipSchema>;
export type RenewMembershipInput = z.infer<typeof renewMembershipSchema>;
export type ExtendMembershipInput = z.infer<typeof extendMembershipSchema>;
export type CancelMembershipInput = z.infer<typeof cancelMembershipSchema>;
export type FreezeMembershipInput = z.infer<typeof freezeMembershipSchema>;
export type UnfreezeMembershipInput = z.infer<typeof unfreezeMembershipSchema>;
