import { z } from "zod";
import { paginationQuerySchema } from "@/validators/users-staff";
import { toCents } from "@/lib/utils/money";

const MONEY_AMOUNT_RE = /^\d+(?:\.\d{1,2})?$/;
const MAX_DECIMAL_12_2_CENTS = BigInt("999999999999"); // 9,999,999,999.99 ETB

export const ALLOWED_RECEIPT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export const moneyAmountSchema = z
  .union([z.number(), z.string().trim()])
  .transform((val) => (typeof val === "number" ? val.toFixed(2) : val))
  .refine(
    (val) => {
      if (!MONEY_AMOUNT_RE.test(val)) return false;
      const cents = toCents(val);
      return cents > BigInt(0) && cents <= MAX_DECIMAL_12_2_CENTS;
    },
    {
      message:
        "Amount must be between 0.01 and 9999999999.99 ETB with at most 2 decimal places",
    }
  );

export const listPaymentsQuerySchema = paginationQuerySchema.extend({
  memberId: z.string().trim().optional(),
  membershipId: z.string().trim().optional(),
  status: z.enum(["pending", "verified", "voided"]).optional(),
  method: z.enum(["cash", "bank_transfer", "telebirr", "online"]).optional(),
  paymentType: z
    .enum(["membership", "personal_training", "product_sale", "other"])
    .optional(),
  search: z.string().trim().max(120).optional(),
  sortBy: z.enum(["paidAt", "createdAt", "amount", "receiptNo"]).default("paidAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const recordPaymentSchema = z
  .object({
    memberId: z.string().trim().nullable().optional(),
    membershipId: z.string().trim().nullable().optional(),
    trainerId: z.string().trim().nullable().optional(),
    paymentType: z.enum([
      "membership",
      "personal_training",
      "product_sale",
      "other",
    ]),
    method: z.enum(["cash", "bank_transfer", "telebirr", "online"]),
    amount: moneyAmountSchema,
    referenceNo: z.string().trim().min(2).max(120).nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
    verifyImmediately: z.boolean().optional().default(false),
  })
  .refine(
    (data) =>
      data.method === "cash" ||
      Boolean(data.referenceNo && data.referenceNo.trim().length > 0),
    {
      message:
        "referenceNo is required for bank_transfer, telebirr, and online payments",
      path: ["referenceNo"],
    }
  )
  .refine(
    (data) =>
      (data.paymentType !== "membership" &&
        data.paymentType !== "personal_training") ||
      Boolean(data.memberId),
    {
      message: "memberId is required for membership and personal_training payments",
      path: ["memberId"],
    }
  )
  .refine(
    (data) => data.paymentType !== "membership" || Boolean(data.membershipId),
    {
      message: "membershipId is required for membership payments",
      path: ["membershipId"],
    }
  )
  .refine(
    (data) => data.paymentType !== "personal_training" || Boolean(data.trainerId),
    {
      message: "trainerId is required for personal_training payments",
      path: ["trainerId"],
    }
  )
  .refine(
    (data) =>
      data.paymentType !== "product_sale" ||
      Boolean(data.note && data.note.trim().length > 0),
    {
      message: "note is required for product_sale payments",
      path: ["note"],
    }
  );

export const voidPaymentSchema = z.object({
  reason: z.string().trim().min(2, "Void reason is required").max(255),
});

export const attachPaymentReceiptSchema = z.object({
  fileUrl: z
    .string()
    .trim()
    .url("Invalid file URL")
    .max(500)
    .refine((url) => url.startsWith("https://"), {
      message: "File URL must use HTTPS",
    }),
  mimeType: z.enum(ALLOWED_RECEIPT_MIME_TYPES, {
    message: "Only JPEG, PNG, WebP, and PDF attachments are allowed",
  }),
});

export const listRefundsQuerySchema = paginationQuerySchema.extend({
  paymentId: z.string().trim().optional(),
  memberId: z.string().trim().optional(),
});

export const createRefundSchema = z.object({
  paymentId: z.string().trim().min(1, "paymentId is required"),
  amount: moneyAmountSchema,
  reason: z.string().trim().min(2, "Refund reason is required").max(255),
});

export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
export type VoidPaymentInput = z.infer<typeof voidPaymentSchema>;
export type AttachPaymentReceiptInput = z.infer<typeof attachPaymentReceiptSchema>;
export type ListRefundsQuery = z.infer<typeof listRefundsQuerySchema>;
export type CreateRefundInput = z.infer<typeof createRefundSchema>;
