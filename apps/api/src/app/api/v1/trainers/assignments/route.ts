import { NextRequest } from "next/server";
import {
  getClientMetadata,
  parseJsonBody,
  parseQuery,
} from "@/lib/http/request";
import { created, paginated, withErrorHandling } from "@/lib/http/response";
import { requireAnyPermission, requirePermission } from "@/lib/auth/guards";
import {
  assignTrainerSchema,
  listAssignmentsQuerySchema,
} from "@/validators/trainers";
import {
  assignMemberToTrainer,
  listAssignmentHistory,
} from "@/services/trainers.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAnyPermission(request, [
    "trainers.manage",
    "members.read",
  ]);
  const query = parseQuery(request, listAssignmentsQuerySchema);
  const result = await listAssignmentHistory(query, auth);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Trainer assignments retrieved"
  );
});

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "trainers.manage");
  const body = await parseJsonBody(request, assignTrainerSchema);
  const meta = getClientMetadata(request);
  const assignment = await assignMemberToTrainer(body, auth, meta);
  return created({ assignment }, "Member assigned to trainer");
});
