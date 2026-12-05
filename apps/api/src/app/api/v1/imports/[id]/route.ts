import { NextRequest } from "next/server";
import { parseQuery } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { listImportsQuerySchema } from "@/validators/imports";
import { getImportDetail } from "@/services/imports.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    await requirePermission(request, "members.import");
    const { id } = await context.params;
    const batchId = parseBigIntId(id, "import ID");
    const query = parseQuery(request, listImportsQuerySchema);
    const detail = await getImportDetail(batchId, query);
    return ok(
      {
        batch: detail.batch,
        rows: {
          items: detail.rows.items,
          pagination: {
            page: detail.rows.page,
            limit: detail.rows.limit,
            total: detail.rows.total,
            totalPages: Math.max(
              1,
              Math.ceil(detail.rows.total / detail.rows.limit)
            ),
          },
        },
      },
      "Import batch retrieved"
    );
  }
);
