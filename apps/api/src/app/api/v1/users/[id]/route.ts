import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { parseBigIntId, updateUserSchema } from "@/validators/users-staff";
import { getUserById, updateUser } from "@/services/users-staff.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const userId = parseBigIntId(id, "user ID");
    const user = await getUserById(userId, auth);
    return ok({ user }, "User retrieved");
  }
);

export const PATCH = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const userId = parseBigIntId(id, "user ID");
    const body = await parseJsonBody(request, updateUserSchema);
    const meta = getClientMetadata(request);
    const user = await updateUser(userId, body, auth, meta);
    return ok({ user }, "User updated");
  }
);
