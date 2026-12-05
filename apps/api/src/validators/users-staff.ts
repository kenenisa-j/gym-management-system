import { z } from "zod";
import { ValidationError } from "@/lib/errors/app-error";
import {
  emailSchema,
  languageSchema,
  passwordSchema,
  phoneSchema,
} from "@/validators/auth";

export const STAFF_ROLE_CODES = [
  "owner",
  "admin",
  "receptionist",
  "trainer",
] as const;

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const listUsersQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  role: z.enum(["owner", "admin", "receptionist", "trainer", "member"]).optional(),
  status: z.enum(["active", "disabled"]).optional(),
  activated: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  sortBy: z.enum(["createdAt", "fullName", "lastLoginAt"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const updateUserSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    phone: phoneSchema.optional(),
    email: emailSchema.nullable().optional(),
    photoUrl: z.string().trim().url("Invalid photo URL").max(500).nullable().optional(),
    preferredLanguage: languageSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export const updateUserStatusSchema = z.object({
  status: z.enum(["active", "disabled"]),
  reason: z.string().trim().max(255).optional(),
});

export const listStaffQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  role: z.enum(STAFF_ROLE_CODES).optional(),
  employmentStatus: z.enum(["active", "on_leave", "terminated"]).optional(),
  status: z.enum(["active", "disabled"]).optional(),
  sortBy: z.enum(["createdAt", "fullName", "hiredOn"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const createStaffSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  phone: phoneSchema,
  email: emailSchema.nullable().optional(),
  preferredLanguage: languageSchema.optional().default("en"),
  roleCode: z.enum(STAFF_ROLE_CODES),
  password: passwordSchema.optional(),
  jobTitle: z.string().trim().max(120).nullable().optional(),
  employmentStatus: z
    .enum(["active", "on_leave", "terminated"])
    .optional()
    .default("active"),
  hiredOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Hired date must be YYYY-MM-DD")
    .nullable()
    .optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  trainerProfile: z
    .object({
      specialization: z.string().trim().max(200).nullable().optional(),
      bio: z.string().trim().max(1000).nullable().optional(),
      isActive: z.boolean().optional().default(true),
    })
    .optional(),
});

export const updateStaffSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    phone: phoneSchema.optional(),
    email: emailSchema.nullable().optional(),
    photoUrl: z.string().trim().url("Invalid photo URL").max(500).nullable().optional(),
    preferredLanguage: languageSchema.optional(),
    jobTitle: z.string().trim().max(120).nullable().optional(),
    employmentStatus: z.enum(["active", "on_leave", "terminated"]).optional(),
    hiredOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Hired date must be YYYY-MM-DD")
      .nullable()
      .optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    trainerProfile: z
      .object({
        specialization: z.string().trim().max(200).nullable().optional(),
        bio: z.string().trim().max(1000).nullable().optional(),
        isActive: z.boolean().optional(),
      })
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export const assignStaffRoleSchema = z.object({
  roleCode: z.enum(STAFF_ROLE_CODES),
  reason: z.string().trim().max(255).optional(),
});

export const updateStaffStatusSchema = z.object({
  status: z.enum(["active", "disabled"]),
  employmentStatus: z.enum(["active", "on_leave", "terminated"]).optional(),
  reason: z.string().trim().max(255).optional(),
});

export const updateRolePermissionsSchema = z.object({
  permissionCodes: z
    .array(z.string().trim().min(1).max(100))
    .max(100),
});

export function parseBigIntId(raw: string, label = "ID"): bigint {
  try {
    const id = BigInt(raw);
    if (id <= BigInt(0)) throw new Error();
    return id;
  } catch {
    throw new ValidationError(`Invalid ${label}`);
  }
}

export function parseSmallIntId(raw: string, label = "ID"): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0 || num > 32767) {
    throw new ValidationError(`Invalid ${label}`);
  }
  return num;
}

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;
export type ListStaffQuery = z.infer<typeof listStaffQuerySchema>;
export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
export type AssignStaffRoleInput = z.infer<typeof assignStaffRoleSchema>;
export type UpdateStaffStatusInput = z.infer<typeof updateStaffStatusSchema>;
export type UpdateRolePermissionsInput = z.infer<typeof updateRolePermissionsSchema>;
