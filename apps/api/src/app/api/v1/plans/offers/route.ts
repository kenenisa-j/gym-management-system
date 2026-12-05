import { NextRequest } from "next/server";
import {
  getClientMetadata,
  parseJsonBody,
  parseQuery,
} from "@/lib/http/request";
import { created, paginated, withErrorHandling } from "@/lib/http/response";
import { requireAuth, requirePermission } from "@/lib/auth/guards";
import {
  createSpecialOfferSchema,
  listOffersQuerySchema,
} from "@/validators/plans";
import {
  createSpecialOffer,
  listSpecialOffers,
} from "@/services/plans.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const query = parseQuery(request, listOffersQuerySchema);
  const result = await listSpecialOffers(query, auth);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Special offers retrieved"
  );
});

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "plans.manage");
  const body = await parseJsonBody(request, createSpecialOfferSchema);
  const meta = getClientMetadata(request);
  const offer = await createSpecialOffer(body, auth, meta);
  return created({ offer }, "Special offer created");
});
