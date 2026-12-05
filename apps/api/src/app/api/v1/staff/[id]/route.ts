import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId, updateStaffSchema } from "@/validators/users-staff";
import { getStaffById, updateStaff } from "@/services/users-staff.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    await requirePermission(request, "staff.manage");
    const { id } = await context.params;
    const userId = parseBigIntId(id, "staff user ID");
    const staff = await getStaffById(userId);
    return ok({ staff }, "Staff member retrieved");
  }
);

export const PATCH = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "staff.manage");
    const { id } = await context.params;
    const userId = parseBigIntId(id, "staff user ID");
    const body = await parseJsonBody(request, updateStaffSchema);
    const meta = getClientMetadata(request);
    const staff = await updateStaff(userId, body, auth, meta);
    return ok({ staff }, "Staff member updated");
  }
);
