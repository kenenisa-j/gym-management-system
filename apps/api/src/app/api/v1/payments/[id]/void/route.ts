import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { voidPaymentSchema } from "@/validators/payments";
import { voidPayment } from "@/services/payments.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "payments.void");
    const { id } = await context.params;
    const paymentId = parseBigIntId(id, "payment ID");
    const body = await parseJsonBody(request, voidPaymentSchema);
    const meta = getClientMetadata(request);
    const payment = await voidPayment(paymentId, body, auth, meta);
    return ok({ payment }, "Payment voided");
  }
);
