import { z } from "zod";
import { paginationQuerySchema } from "@/validators/users-staff";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const listTrainersQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  specialization: z.string().trim().max(120).optional(),
  sortBy: z.enum(["fullName", "createdAt"]).default("fullName"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});

export const createTrainerSchema = z.object({
  userId: z.string().trim().min(1, "userId is required"),
  specialization: z.string().trim().max(200).nullable().optional(),
  bio: z.string().trim().max(1000).nullable().optional(),
  isActive: z.boolean().optional().default(true),
});

export const updateTrainerSchema = z
  .object({
    specialization: z.string().trim().max(200).nullable().optional(),
    bio: z.string().trim().max(1000).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export const assignTrainerSchema = z
  .object({
    memberId: z.string().trim().min(1, "memberId is required"),
    trainerId: z.string().trim().min(1, "trainerId is required"),
    startDate: z.string().regex(DATE_RE, "startDate must be YYYY-MM-DD").optional(),
    endDate: z
      .string()
      .regex(DATE_RE, "endDate must be YYYY-MM-DD")
      .nullable()
      .optional(),
    reason: z.string().trim().max(255).nullable().optional(),
  })
  .refine(
    (data) =>
      !data.startDate || !data.endDate || data.endDate >= data.startDate,
    {
      message: "endDate must be on or after startDate",
      path: ["endDate"],
    }
  );

export const reassignTrainerSchema = z.object({
  memberId: z.string().trim().min(1, "memberId is required"),
  newTrainerId: z.string().trim().min(1, "newTrainerId is required"),
  startDate: z.string().regex(DATE_RE, "startDate must be YYYY-MM-DD").optional(),
  reason: z.string().trim().min(2, "Reassignment reason is required").max(255),
});

export const endAssignmentSchema = z.object({
  endDate: z.string().regex(DATE_RE, "endDate must be YYYY-MM-DD").optional(),
  reason: z.string().trim().max(255).optional(),
});

export const listAssignmentsQuerySchema = paginationQuerySchema.extend({
  trainerId: z.string().trim().optional(),
  memberId: z.string().trim().optional(),
  activeOnly: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});

export type ListTrainersQuery = z.infer<typeof listTrainersQuerySchema>;
export type CreateTrainerInput = z.infer<typeof createTrainerSchema>;
export type UpdateTrainerInput = z.infer<typeof updateTrainerSchema>;
export type AssignTrainerInput = z.infer<typeof assignTrainerSchema>;
export type ReassignTrainerInput = z.infer<typeof reassignTrainerSchema>;
export type EndAssignmentInput = z.infer<typeof endAssignmentSchema>;
export type ListAssignmentsQuery = z.infer<typeof listAssignmentsQuerySchema>;
