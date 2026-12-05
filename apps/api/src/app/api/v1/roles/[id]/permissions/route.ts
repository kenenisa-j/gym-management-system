import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireRole } from "@/lib/auth/guards";
import {
  parseSmallIntId,
  updateRolePermissionsSchema,
} from "@/validators/users-staff";
import { updateRolePermissions } from "@/services/users-staff.service";

export const PUT = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireRole(request, ["owner"]);
    const { id } = await context.params;
    const roleId = parseSmallIntId(id, "role ID");
    const body = await parseJsonBody(request, updateRolePermissionsSchema);
    const meta = getClientMetadata(request);
    const role = await updateRolePermissions(roleId, body, auth, meta);
    return ok({ role }, "Role permissions updated");
  }
);
