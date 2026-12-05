import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { getOwnMemberProfile } from "@/services/members.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const member = await getOwnMemberProfile(auth);
  return ok({ member }, "Member profile retrieved");
});
