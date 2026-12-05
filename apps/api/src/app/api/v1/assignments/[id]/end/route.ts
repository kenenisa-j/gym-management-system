import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { endAssignmentSchema } from "@/validators/workout-plans";
import { endAssignment } from "@/services/workout-plans.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "workout_plans.assign");
    const { id } = await context.params;
    const assignmentId = parseBigIntId(id, "assignment ID");
    const body = await parseJsonBody(request, endAssignmentSchema);
    const meta = getClientMetadata(request);
    const assignment = await endAssignment(assignmentId, body, auth, meta);
    return ok({ assignment }, "Workout plan assignment ended");
  }
);
