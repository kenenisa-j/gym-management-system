import { NextRequest } from "next/server";
import {
  getClientMetadata,
  parseJsonBody,
  parseQuery,
} from "@/lib/http/request";
import { created, paginated, withErrorHandling } from "@/lib/http/response";
import { requireAnyPermission, requirePermission } from "@/lib/auth/guards";
import {
  assignMembershipSchema,
  listMembershipsQuerySchema,
} from "@/validators/memberships";
import {
  assignMembership,
  listMemberships,
} from "@/services/memberships.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAnyPermission(request, [
    "memberships.manage",
    "members.read",
  ]);
  const query = parseQuery(request, listMembershipsQuerySchema);
  const result = await listMemberships(query, auth);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Memberships retrieved"
  );
});

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "memberships.manage");
  const body = await parseJsonBody(request, assignMembershipSchema);
  const meta = getClientMetadata(request);
  const membership = await assignMembership(body, auth, meta);
  return created({ membership }, "Membership assigned successfully");
});
