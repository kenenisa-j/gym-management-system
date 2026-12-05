import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { undoImport } from "@/services/imports.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "members.import");
    const { id } = await context.params;
    const batchId = parseBigIntId(id, "import ID");
    const result = await undoImport(batchId, auth);
    return ok(result, "Import undone");
  }
);
