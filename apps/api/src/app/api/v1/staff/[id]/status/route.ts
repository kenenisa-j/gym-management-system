import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import {
  parseBigIntId,
  updateStaffStatusSchema,
} from "@/validators/users-staff";
import { updateStaffStatus } from "@/services/users-staff.service";

export const PATCH = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "staff.manage");
    const { id } = await context.params;
    const userId = parseBigIntId(id, "staff user ID");
    const body = await parseJsonBody(request, updateStaffStatusSchema);
    const meta = getClientMetadata(request);
    const staff = await updateStaffStatus(userId, body, auth, meta);
    return ok({ staff }, "Staff status updated");
  }
);
