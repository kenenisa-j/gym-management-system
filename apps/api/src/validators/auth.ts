import { z } from "zod";

const E164_PHONE_RE = /^\+[1-9][0-9]{7,14}$/;
const ETHIOPIA_LOCAL_RE = /^0([79][0-9]{8})$/;

export function normalizePhone(raw: string): string {
  const cleaned = raw.replace(/[\s()-]/g, "").trim();
  const ethMatch = cleaned.match(ETHIOPIA_LOCAL_RE);
  if (ethMatch) {
    return `+251${ethMatch[1]}`;
  }
  return cleaned;
}

export const phoneSchema = z
  .string()
  .trim()
  .transform(normalizePhone)
  .refine((val) => E164_PHONE_RE.test(val), {
    message:
      "Phone number must be in valid international E.164 format (e.g. +251911234567)",
  });

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Invalid email address")
  .max(255);

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters long")
  .max(128, "Password must not exceed 128 characters");

export const languageSchema = z.enum(["en", "am", "om"]);

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  phone: phoneSchema,
  email: emailSchema.optional().nullable(),
  password: passwordSchema,
  preferredLanguage: languageSchema.optional().default("en"),
  gender: z.enum(["male", "female", "other"]).optional().nullable(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date of birth must be YYYY-MM-DD")
    .optional()
    .nullable(),
  address: z.string().trim().max(255).optional().nullable(),
  emergencyContactName: z.string().trim().max(120).optional().nullable(),
  emergencyContactPhone: phoneSchema.optional().nullable(),
  deviceInfo: z.string().trim().max(255).optional().nullable(),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(3, "Phone or email is required").max(255),
  password: z.string().min(1, "Password is required").max(128),
  deviceInfo: z.string().trim().max(255).optional().nullable(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().trim().min(10).optional(),
  deviceInfo: z.string().trim().max(255).optional().nullable(),
});

export const logoutSchema = z.object({
  refreshToken: z.string().trim().min(10).optional(),
});

export const authCodeRequestSchema = z.object({
  identifier: z.string().trim().min(3, "Phone or email is required").max(255),
  channel: z.enum(["sms", "email"]).optional().default("sms"),
});

export const activationConfirmSchema = z.object({
  identifier: z.string().trim().min(3).max(255),
  code: z.string().trim().regex(/^\d{6}$/, "Code must be a 6-digit number"),
  password: passwordSchema,
  deviceInfo: z.string().trim().max(255).optional().nullable(),
});

export const passwordResetConfirmSchema = z.object({
  identifier: z.string().trim().min(3).max(255),
  code: z.string().trim().regex(/^\d{6}$/, "Code must be a 6-digit number"),
  newPassword: passwordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required").max(128),
  newPassword: passwordSchema,
  revokeOtherSessions: z.boolean().optional().default(true),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;
export type AuthCodeRequestInput = z.infer<typeof authCodeRequestSchema>;
export type ActivationConfirmInput = z.infer<typeof activationConfirmSchema>;
export type PasswordResetConfirmInput = z.infer<typeof passwordResetConfirmSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
