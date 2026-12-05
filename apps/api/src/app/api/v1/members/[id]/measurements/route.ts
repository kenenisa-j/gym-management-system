import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { created, ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { createMeasurementSchema } from "@/validators/progress";
import {
  createMemberMeasurement,
  listMemberMeasurements,
} from "@/services/progress.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "progress.read");
    const { id } = await context.params;
    const memberId = parseBigIntId(id, "member ID");
    const measurements = await listMemberMeasurements(memberId, auth);
    return ok({ measurements }, "Member measurements retrieved");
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
    const body = await parseJsonBody(request, createMeasurementSchema);
    const meta = getClientMetadata(request);
    const measurement = await createMemberMeasurement(
      memberId,
      body,
      auth,
      meta
    );
    return created({ measurement }, "Body measurement recorded");
  }
);
