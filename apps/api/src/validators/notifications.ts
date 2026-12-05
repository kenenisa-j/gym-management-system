import { z } from "zod";

export const listNotificationsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    unread_only: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
  })
  .transform((data) => ({
    page: data.page,
    page_size: data.page_size ?? data.limit ?? 25,
    unread_only: data.unread_only,
  }));

export const pushTokenValueSchema = z
  .string()
  .trim()
  .min(1, "Push token is required")
  .max(512, "Push token must not exceed 512 characters");

export const pushTokenSchema = z.object({
  token: pushTokenValueSchema,
  platform: z.enum(["android", "ios"]),
});

export type ListNotificationsQuery = z.infer<
  typeof listNotificationsQuerySchema
>;
export type PushTokenInput = z.infer<typeof pushTokenSchema>;
