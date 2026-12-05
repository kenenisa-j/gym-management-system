import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { listTrainerMembers } from "@/services/trainers.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const trainerId = parseBigIntId(id, "trainer ID");
    const members = await listTrainerMembers(trainerId, auth);
    return ok({ members }, "Assigned members retrieved");
  }
);
