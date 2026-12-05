import { NextRequest } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { setTrainerActiveStatus } from "@/services/trainers.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "trainers.manage");
    const { id } = await context.params;
    const trainerId = parseBigIntId(id, "trainer ID");
    const meta = getClientMetadata(request);
    const trainer = await setTrainerActiveStatus(trainerId, false, auth, meta);
    return ok({ trainer }, "Trainer deactivated");
  }
);
