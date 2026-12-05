import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { getPaymentById } from "@/services/payments.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const paymentId = parseBigIntId(id, "payment ID");
    const payment = await getPaymentById(paymentId, auth);
    return ok({ payment }, "Payment retrieved");
  }
);
