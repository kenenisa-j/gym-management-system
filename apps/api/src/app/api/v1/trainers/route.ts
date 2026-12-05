import { NextRequest } from "next/server";
import {
  getClientMetadata,
  parseJsonBody,
  parseQuery,
} from "@/lib/http/request";
import { created, paginated, withErrorHandling } from "@/lib/http/response";
import { requireAuth, requirePermission } from "@/lib/auth/guards";
import {
  createTrainerSchema,
  listTrainersQuerySchema,
} from "@/validators/trainers";
import {
  createTrainerProfile,
  listTrainers,
} from "@/services/trainers.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);
  const query = parseQuery(request, listTrainersQuerySchema);
  const result = await listTrainers(query, auth);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Trainers retrieved"
  );
});

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "trainers.manage");
  const body = await parseJsonBody(request, createTrainerSchema);
  const meta = getClientMetadata(request);
  const trainer = await createTrainerProfile(body, auth, meta);
  return created({ trainer }, "Trainer profile created");
});
