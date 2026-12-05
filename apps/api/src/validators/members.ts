import { z } from "zod";
import {
  emailSchema,
  languageSchema,
  passwordSchema,
  phoneSchema,
} from "@/validators/auth";
import { paginationQuerySchema } from "@/validators/users-staff";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const listMembersQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  status: z
    .enum(["active", "expired", "suspended", "frozen", "inactive"])
    .optional(),
  manualStatus: z.enum(["none", "suspended", "frozen", "inactive"]).optional(),
  gender: z.enum(["male", "female", "other"]).optional(),
  accountStatus: z.enum(["active", "disabled"]).optional(),
  sortBy: z
    .enum(["createdAt", "registeredOn", "fullName", "membershipCode"])
    .default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const createMemberSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  phone: phoneSchema,
  email: emailSchema.nullable().optional(),
  preferredLanguage: languageSchema.optional().default("en"),
  password: passwordSchema.optional(),
  gender: z.enum(["male", "female", "other"]).nullable().optional(),
  dateOfBirth: z
    .string()
    .regex(DATE_RE, "Date of birth must be YYYY-MM-DD")
    .nullable()
    .optional(),
  address: z.string().trim().max(255).nullable().optional(),
  emergencyContactName: z.string().trim().max(120).nullable().optional(),
  emergencyContactPhone: phoneSchema.nullable().optional(),
  registeredOn: z
    .string()
    .regex(DATE_RE, "Registered date must be YYYY-MM-DD")
    .optional(),
});

export const updateMemberSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    phone: phoneSchema.optional(),
    email: emailSchema.nullable().optional(),
    photoUrl: z.string().trim().url("Invalid photo URL").max(500).nullable().optional(),
    preferredLanguage: languageSchema.optional(),
    gender: z.enum(["male", "female", "other"]).nullable().optional(),
    dateOfBirth: z
      .string()
      .regex(DATE_RE, "Date of birth must be YYYY-MM-DD")
      .nullable()
      .optional(),
    address: z.string().trim().max(255).nullable().optional(),
    emergencyContactName: z.string().trim().max(120).nullable().optional(),
    emergencyContactPhone: phoneSchema.nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export const updateMemberStatusSchema = z
  .object({
    manualStatus: z.enum(["none", "suspended", "frozen", "inactive"]),
    reason: z.string().trim().min(2).max(255).optional(),
    accountStatus: z.enum(["active", "disabled"]).optional(),
  })
  .refine(
    (data) => data.manualStatus === "none" || Boolean(data.reason?.trim()),
    {
      message: "Reason is required when setting a manual status",
      path: ["reason"],
    }
  );

export const deactivateMemberSchema = z.object({
  reason: z.string().trim().min(2, "Reason is required").max(255),
});

export const createMemberNoteSchema = z.object({
  body: z.string().trim().min(1, "Note body is required").max(2000),
  isPrivate: z.boolean().optional().default(true),
});

export type ListMembersQuery = z.infer<typeof listMembersQuerySchema>;
export type CreateMemberInput = z.infer<typeof createMemberSchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
export type UpdateMemberStatusInput = z.infer<typeof updateMemberStatusSchema>;
export type DeactivateMemberInput = z.infer<typeof deactivateMemberSchema>;
export type CreateMemberNoteInput = z.infer<typeof createMemberNoteSchema>;
