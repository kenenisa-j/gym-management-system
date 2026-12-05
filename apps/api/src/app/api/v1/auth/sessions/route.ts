import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { listActiveSessions } from "@/services/auth.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const sessions = await listActiveSessions(auth.userId);
  return ok({ sessions }, "Active sessions retrieved");
});
