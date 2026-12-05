import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { created, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { attachPaymentReceiptSchema } from "@/validators/payments";
import { attachPaymentReceipt } from "@/services/payments.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "payments.record");
    const { id } = await context.params;
    const paymentId = parseBigIntId(id, "payment ID");
    const body = await parseJsonBody(request, attachPaymentReceiptSchema);
    const meta = getClientMetadata(request);
    const attachment = await attachPaymentReceipt(paymentId, body, auth, meta);
    return created({ attachment }, "Payment receipt attachment added");
  }
);
