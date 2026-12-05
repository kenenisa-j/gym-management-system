import { NextRequest } from "next/server";
import {
  getClientMetadata,
  parseJsonBody,
  parseQuery,
} from "@/lib/http/request";
import { created, paginated, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import {
  assignPlanSchema,
  listAssignmentsQuerySchema,
} from "@/validators/workout-plans";
import {
  createAssignments,
  listAssignments,
} from "@/services/workout-plans.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "workout_plans.assign");
  const query = parseQuery(request, listAssignmentsQuerySchema);
  const result = await listAssignments(query, auth);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Workout plan assignments retrieved"
  );
});

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "workout_plans.assign");
  const body = await parseJsonBody(request, assignPlanSchema);
  const meta = getClientMetadata(request);
  const assignments = await createAssignments(body, auth, meta);
  return created({ assignments }, "Workout plan assigned");
});
