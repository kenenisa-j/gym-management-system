import { NextRequest } from "next/server";
import {
  getClientMetadata,
  parseJsonBody,
  parseQuery,
} from "@/lib/http/request";
import { created, paginated, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import {
  createStaffSchema,
  listStaffQuerySchema,
} from "@/validators/users-staff";
import { createStaff, listStaff } from "@/services/users-staff.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requirePermission(request, "staff.manage");
  const query = parseQuery(request, listStaffQuerySchema);
  const result = await listStaff(query);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Staff list retrieved"
  );
});

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "staff.manage");
  const body = await parseJsonBody(request, createStaffSchema);
  const meta = getClientMetadata(request);
  const staff = await createStaff(body, auth, meta);
  return created({ staff }, "Staff member created");
});
