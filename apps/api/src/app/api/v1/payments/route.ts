import { NextRequest } from "next/server";
import {
  getClientMetadata,
  parseJsonBody,
  parseQuery,
} from "@/lib/http/request";
import { created, paginated, withErrorHandling } from "@/lib/http/response";
import { requireAnyPermission, requirePermission } from "@/lib/auth/guards";
import {
  listPaymentsQuerySchema,
  recordPaymentSchema,
} from "@/validators/payments";
import { listPayments, recordPayment } from "@/services/payments.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requireAnyPermission(request, [
    "payments.record",
    "payments.verify",
    "payments.void",
    "payments.refund",
    "finance.view",
  ]);
  const query = parseQuery(request, listPaymentsQuerySchema);
  const result = await listPayments(query);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Payments retrieved"
  );
});

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "payments.record");
  const body = await parseJsonBody(request, recordPaymentSchema);
  const meta = getClientMetadata(request);
  const payment = await recordPayment(body, auth, meta);
  return created({ payment }, "Payment recorded successfully");
});
