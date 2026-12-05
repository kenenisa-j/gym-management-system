import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { getTrainerStats } from "@/services/trainers.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const trainerId = parseBigIntId(id, "trainer ID");
    const stats = await getTrainerStats(trainerId, auth);
    return ok({ stats }, "Trainer stats retrieved");
  }
);
