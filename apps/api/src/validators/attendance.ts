import { z } from "zod";
import { paginationQuerySchema } from "@/validators/users-staff";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const listAttendanceQuerySchema = paginationQuerySchema.extend({
  memberId: z.string().trim().optional(),
  fromDate: z.string().regex(DATE_RE, "fromDate must be YYYY-MM-DD").optional(),
  toDate: z.string().regex(DATE_RE, "toDate must be YYYY-MM-DD").optional(),
  method: z.enum(["qr", "manual"]).optional(),
  openOnly: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const qrScanSchema = z.object({
  qrToken: z.string().trim().min(10, "Invalid QR token").max(512),
});

export const validateQrSchema = z.object({
  token: z.string().trim().min(10, "Invalid QR token").max(512),
});

export const CHECKIN_RESULTS = [
  "success",
  "expired",
  "frozen",
  "suspended",
  "inactive",
  "already_checked_in",
  "already_checked_out",
  "invalid_qr",
] as const;

export const listCheckinAttemptsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    page_size: z.coerce.number().int().min(1).max(100).optional(),
    result: z.enum(CHECKIN_RESULTS).optional(),
    from: z.string().regex(DATE_RE, "from must be YYYY-MM-DD").optional(),
    to: z.string().regex(DATE_RE, "to must be YYYY-MM-DD").optional(),
    member_id: z.string().trim().regex(/^\d+$/, "member_id must be a positive integer").optional(),
  })
  .transform((data) => ({
    page: data.page,
    limit: data.limit ?? data.page_size ?? 20,
    result: data.result,
    from: data.from,
    to: data.to,
    memberId: data.member_id,
  }));

export const manualCheckInSchema = z
  .object({
    memberId: z.string().trim().min(1, "memberId is required"),
    override: z.boolean().optional().default(false),
    overrideReason: z.string().trim().min(2).max(255).optional(),
  })
  .refine((data) => !data.override || Boolean(data.overrideReason?.trim()), {
    message: "overrideReason is required when override is true",
    path: ["overrideReason"],
  });

export const manualCheckOutSchema = z.object({
  memberId: z.string().trim().min(1, "memberId is required"),
});

export type ListAttendanceQuery = z.infer<typeof listAttendanceQuerySchema>;
export type QrScanInput = z.infer<typeof qrScanSchema>;
export type ValidateQrInput = z.infer<typeof validateQrSchema>;
export type ListCheckinAttemptsQuery = z.infer<
  typeof listCheckinAttemptsQuerySchema
>;
export type ManualCheckInInput = z.infer<typeof manualCheckInSchema>;
export type ManualCheckOutInput = z.infer<typeof manualCheckOutSchema>;
