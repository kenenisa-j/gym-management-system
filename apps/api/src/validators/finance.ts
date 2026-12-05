import { z } from "zod";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_MONEY_CENTS = BigInt("999999999999"); // 9,999,999,999.99 ETB (numeric(12,2))

export const EXPENSE_CATEGORIES = [
  "rent",
  "electricity",
  "water",
  "salaries",
  "equipment_purchase",
  "equipment_maintenance",
  "cleaning",
  "other",
] as const;

export const moneyAmountSchema = z
  .union([z.string(), z.number()])
  .transform((val) => String(val).trim())
  .refine((val) => /^\d+(\.\d{1,2})?$/.test(val), {
    message: "Amount must be a positive decimal with up to 2 decimal places",
  })
  .refine(
    (val) => {
      const [whole, frac = ""] = val.split(".");
      const cents =
        BigInt(whole!) * BigInt(100) + BigInt(frac.padEnd(2, "0"));
      return cents > BigInt(0) && cents <= MAX_MONEY_CENTS;
    },
    {
      message: "Amount must be greater than 0 and at most 9999999999.99 ETB",
    }
  );

export const listExpensesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    page_size: z.coerce.number().int().min(1).max(100).optional(),
    category: z.enum(EXPENSE_CATEGORIES).optional(),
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
    category: d.category,
    from: d.from,
    to: d.to,
  }));

export const createExpenseSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  amount: moneyAmountSchema,
  spent_on: z
    .string()
    .regex(DATE_RE, "spent_on must be YYYY-MM-DD")
    .optional(),
  description: z.string().trim().max(1000).optional(),
  receipt_file_id: z.number().int().positive().nullable().optional(),
});

export const updateExpenseSchema = z
  .object({
    category: z.enum(EXPENSE_CATEGORIES).optional(),
    amount: moneyAmountSchema.optional(),
    spent_on: z
      .string()
      .regex(DATE_RE, "spent_on must be YYYY-MM-DD")
      .optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    receipt_file_id: z.number().int().positive().nullable().optional(),
  })
  .refine(
    (d) =>
      d.category !== undefined ||
      d.amount !== undefined ||
      d.spent_on !== undefined ||
      d.description !== undefined ||
      d.receipt_file_id !== undefined,
    { message: "At least one field must be provided to update" }
  );

export const voidExpenseSchema = z.object({
  reason: z.string().trim().min(2, "Void reason is required").max(500),
});

export const financeSummaryQuerySchema = z
  .object({
    from: z.string().regex(DATE_RE, "from must be YYYY-MM-DD"),
    to: z.string().regex(DATE_RE, "to must be YYYY-MM-DD"),
  })
  .refine((d) => d.from <= d.to, {
    message: "from date must be on or before to date",
    path: ["from"],
  });

export const financeMonthlyQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export const listOutstandingQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    page_size: z.coerce.number().int().min(1).max(100).optional(),
  })
  .transform((d) => ({
    page: d.page,
    limit: d.limit ?? d.page_size ?? 20,
  }));

export type ListExpensesQuery = z.infer<typeof listExpensesQuerySchema>;
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;
export type VoidExpenseInput = z.infer<typeof voidExpenseSchema>;
export type FinanceSummaryQuery = z.infer<typeof financeSummaryQuerySchema>;
export type FinanceMonthlyQuery = z.infer<typeof financeMonthlyQuerySchema>;
export type ListOutstandingQuery = z.infer<typeof listOutstandingQuerySchema>;
