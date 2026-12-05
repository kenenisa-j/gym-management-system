import { NextRequest, NextResponse } from "next/server";
import { withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { generateImportTemplate } from "@/services/imports.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requirePermission(request, "members.import");
  const buffer = await generateImportTemplate();

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition":
        'attachment; filename="member-import-template.xlsx"',
      "Cache-Control": "no-store",
    },
  });
});
