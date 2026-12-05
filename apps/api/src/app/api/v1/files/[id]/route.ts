import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { getSignedFileUrl } from "@/services/files.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const fileId = parseBigIntId(id, "file ID");
    const baseOrigin =
      process.env.FILE_BASE_URL?.trim() || request.nextUrl.origin;
    const result = await getSignedFileUrl(fileId, baseOrigin, auth);
    return ok(result, "File URL generated");
  }
);
