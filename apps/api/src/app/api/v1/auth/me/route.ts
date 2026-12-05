import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { getAuthenticatedProfile } from "@/services/auth.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const user = await getAuthenticatedProfile(auth.userId);
  return ok({ user }, "Profile retrieved");
});
