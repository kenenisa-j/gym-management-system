import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { updateSpecialOfferSchema } from "@/validators/plans";
import { updateSpecialOffer } from "@/services/plans.service";

export const PATCH = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ offerId: string }> }
  ) => {
    const auth = await requirePermission(request, "plans.manage");
    const { offerId: rawOfferId } = await context.params;
    const offerId = parseBigIntId(rawOfferId, "offer ID");
    const body = await parseJsonBody(request, updateSpecialOfferSchema);
    const meta = getClientMetadata(request);
    const offer = await updateSpecialOffer(offerId, body, auth, meta);
    return ok({ offer }, "Special offer updated");
  }
);
