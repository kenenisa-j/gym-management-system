import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { listOwnMemberships } from "@/services/memberships.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const memberships = await listOwnMemberships(auth);
  return ok({ memberships }, "My memberships retrieved");
});
