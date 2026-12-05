import { NextRequest } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { commitImport } from "@/services/imports.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "members.import");
    const { id } = await context.params;
    const batchId = parseBigIntId(id, "import ID");
    const meta = getClientMetadata(request);
    const batch = await commitImport(batchId, auth, meta);
    return ok(batch, "Import committed");
  }
);
