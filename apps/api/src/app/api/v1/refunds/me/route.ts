import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { listOwnRefunds } from "@/services/payments.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const refunds = await listOwnRefunds(auth);
  return ok({ refunds }, "My refunds retrieved");
});
