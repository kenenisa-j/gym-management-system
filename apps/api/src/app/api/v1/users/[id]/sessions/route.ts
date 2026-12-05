import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { listUserSessions } from "@/services/users-staff.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const userId = parseBigIntId(id, "user ID");
    const sessions = await listUserSessions(userId, auth);
    return ok({ sessions }, "User sessions retrieved");
  }
);
