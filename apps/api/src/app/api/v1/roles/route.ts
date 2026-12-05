import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { listRolesWithPermissions } from "@/services/users-staff.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requirePermission(request, "staff.manage");
  const roles = await listRolesWithPermissions();
  return ok({ roles }, "Roles retrieved");
});
