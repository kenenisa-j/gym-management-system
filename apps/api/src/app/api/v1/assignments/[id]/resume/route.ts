import { NextRequest } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { resumeAssignment } from "@/services/workout-plans.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "workout_plans.assign");
    const { id } = await context.params;
    const assignmentId = parseBigIntId(id, "assignment ID");
    const meta = getClientMetadata(request);
    const assignment = await resumeAssignment(assignmentId, auth, meta);
    return ok({ assignment }, "Workout plan assignment resumed");
  }
);
