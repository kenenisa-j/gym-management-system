import { NextRequest } from "next/server";
import {
  getClientMetadata,
  parseJsonBody,
  parseQuery,
} from "@/lib/http/request";
import { created, paginated, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import {
  createMemberSchema,
  listMembersQuerySchema,
} from "@/validators/members";
import {
  listMembers,
  registerMemberByStaff,
} from "@/services/members.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "members.read");
  const query = parseQuery(request, listMembersQuerySchema);
  const result = await listMembers(query, auth);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Members retrieved"
  );
});

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "members.write");
  const body = await parseJsonBody(request, createMemberSchema);
  const meta = getClientMetadata(request);
  const member = await registerMemberByStaff(body, auth, meta);
  return created({ member }, "Member registered successfully");
});
