import { NextRequest } from "next/server";
import {
  getClientMetadata,
  parseJsonBody,
  parseQuery,
} from "@/lib/http/request";
import { created, paginated, withErrorHandling } from "@/lib/http/response";
import { requireAnyPermission, requirePermission } from "@/lib/auth/guards";
import { createRefundSchema, listRefundsQuerySchema } from "@/validators/payments";
import { createRefund, listRefunds } from "@/services/payments.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requireAnyPermission(request, [
    "payments.refund",
    "finance.view",
    "payments.record",
  ]);
  const query = parseQuery(request, listRefundsQuerySchema);
  const result = await listRefunds(query);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Refunds retrieved"
  );
});

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "payments.refund");
  const body = await parseJsonBody(request, createRefundSchema);
  const meta = getClientMetadata(request);
  const refund = await createRefund(body, auth, meta);
  return created({ refund }, "Refund approved and recorded");
});
