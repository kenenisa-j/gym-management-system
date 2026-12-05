import { z } from "zod";

export const FILE_PURPOSES = [
  "payment_proof",
  "expense_receipt",
  "avatar",
  "logo",
] as const;

export const filePurposeSchema = z.enum(FILE_PURPOSES);

export type FilePurpose = z.infer<typeof filePurposeSchema>;
