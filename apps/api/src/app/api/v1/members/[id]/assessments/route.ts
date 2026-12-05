import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { created, ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { createAssessmentSchema } from "@/validators/progress";
import {
  createMemberAssessment,
  listMemberAssessments,
} from "@/services/progress.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "progress.read");
    const { id } = await context.params;
    const memberId = parseBigIntId(id, "member ID");
    const assessments = await listMemberAssessments(memberId, auth);
    return ok({ assessments }, "Member fitness assessments retrieved");
  }
);

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "progress.write");
    const { id } = await context.params;
    const memberId = parseBigIntId(id, "member ID");
    const body = await parseJsonBody(request, createAssessmentSchema);
    const meta = getClientMetadata(request);
    const assessment = await createMemberAssessment(
      memberId,
      body,
      auth,
      meta
    );
    return created({ assessment }, "Fitness assessment recorded");
  }
);
