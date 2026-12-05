import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { created, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { reassignTrainerSchema } from "@/validators/trainers";
import { reassignMemberTrainer } from "@/services/trainers.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "trainers.manage");
  const body = await parseJsonBody(request, reassignTrainerSchema);
  const meta = getClientMetadata(request);
  const assignment = await reassignMemberTrainer(body, auth, meta);
  return created({ assignment }, "Member reassigned to new trainer");
});
