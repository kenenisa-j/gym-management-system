import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { created, ok, withErrorHandling } from "@/lib/http/response";
import { requireRole } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import {
  sessionClientIdSchema,
  upsertWorkoutSessionSchema,
} from "@/validators/workout-sessions";
import {
  getMyWorkoutSessionById,
  upsertWorkoutSession,
} from "@/services/workout-sessions.service";

// Handles GET /api/v1/me/workout-sessions/{id} (numeric ID)
export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireRole(request, ["member"]);
    const { id } = await context.params;
    const sessionId = parseBigIntId(id, "workout session ID");
    const session = await getMyWorkoutSessionById(sessionId, auth);
    return ok({ session }, "Workout session retrieved");
  }
);

// Handles PUT /api/v1/me/workout-sessions/{client_id} (UUID)
export const PUT = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireRole(request, ["member"]);
    const { id } = await context.params;
    const clientId = sessionClientIdSchema.parse(id);
    const body = await parseJsonBody(request, upsertWorkoutSessionSchema);
    const meta = getClientMetadata(request);
    const result = await upsertWorkoutSession(clientId, body, auth, meta);

    if (result.created) {
      return created({ session: result.session }, "Workout session created");
    }
    return ok({ session: result.session }, "Workout session updated");
  }
);
