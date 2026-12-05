import { NextRequest, NextResponse } from "next/server";
import { parseQuery } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { ForbiddenError, NotFoundError } from "@/lib/errors/app-error";
import {
  formatReportCsv,
  formatReportPdf,
  formatReportXlsx,
} from "@/lib/reports/exporters";
import {
  reportNameSchema,
  runReportQuerySchema,
} from "@/validators/reports";
import { runReport } from "@/services/reports.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ report: string }> }
  ) => {
    const auth = await requirePermission(request, "reports.view");
    const { report: rawReport } = await context.params;
    const parsedName = reportNameSchema.safeParse(rawReport);
    if (!parsedName.success) {
      throw new NotFoundError(`Report '${rawReport}' not found`);
    }

    const query = parseQuery(request, runReportQuerySchema);
    if (query.format !== "json" && !auth.permissions.has("reports.export")) {
      throw new ForbiddenError(
        "You do not have permission to export reports"
      );
    }

    const report = await runReport(parsedName.data, query);
    const filenameBase = `${report.name}-${report.from}-to-${report.to}`;

    if (query.format === "csv") {
      const csv = formatReportCsv(report);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filenameBase}.csv"`,
        },
      });
    }

    if (query.format === "xlsx") {
      const buffer = await formatReportXlsx(report);
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${filenameBase}.xlsx"`,
        },
      });
    }

    if (query.format === "pdf") {
      const buffer = await formatReportPdf(report);
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filenameBase}.pdf"`,
        },
      });
    }

    return ok(report, "Report generated");
  }
);
