import { NextRequest } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { verifyPayment } from "@/services/payments.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "payments.verify");
    const { id } = await context.params;
    const paymentId = parseBigIntId(id, "payment ID");
    const meta = getClientMetadata(request);
    const payment = await verifyPayment(paymentId, auth, meta);
    return ok({ payment }, "Payment verified");
  }
);
