import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { updateTrainerSchema } from "@/validators/trainers";
import {
  getTrainerById,
  updateTrainerProfile,
} from "@/services/trainers.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const trainerId = parseBigIntId(id, "trainer ID");
    const trainer = await getTrainerById(trainerId, auth);
    return ok({ trainer }, "Trainer retrieved");
  }
);

export const PATCH = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const trainerId = parseBigIntId(id, "trainer ID");
    const body = await parseJsonBody(request, updateTrainerSchema);
    const meta = getClientMetadata(request);
    const trainer = await updateTrainerProfile(trainerId, body, auth, meta);
    return ok({ trainer }, "Trainer profile updated");
  }
);
