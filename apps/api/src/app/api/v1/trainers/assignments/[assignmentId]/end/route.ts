import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { endAssignmentSchema } from "@/validators/trainers";
import { endTrainerAssignment } from "@/services/trainers.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ assignmentId: string }> }
  ) => {
    const auth = await requirePermission(request, "trainers.manage");
    const { assignmentId: rawId } = await context.params;
    const assignmentId = parseBigIntId(rawId, "assignment ID");
    const contentType = request.headers.get("content-type") ?? "";
    const body = contentType.includes("application/json")
      ? await parseJsonBody(request, endAssignmentSchema)
      : {};
    const meta = getClientMetadata(request);
    const assignment = await endTrainerAssignment(assignmentId, body, auth, meta);
    return ok({ assignment }, "Trainer assignment ended");
  }
);
