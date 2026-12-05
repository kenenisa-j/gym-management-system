import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { listOwnPayments } from "@/services/payments.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const payments = await listOwnPayments(auth);
  return ok({ payments }, "My payments retrieved");
});
