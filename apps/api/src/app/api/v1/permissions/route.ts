import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { listAllPermissions } from "@/services/users-staff.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requirePermission(request, "staff.manage");
  const permissions = await listAllPermissions();
  return ok({ permissions }, "Permissions retrieved");
});
