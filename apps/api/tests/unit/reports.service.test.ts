import { describe, it, expect } from "vitest";
import {
  escapeCsvCell,
  formatReportCsv,
  formatReportPdf,
  formatReportXlsx,
  ReportData,
} from "@/lib/reports/exporters";
import { decimalToCents, formatMoneyCents } from "@/services/reports.service";

const sampleReport: ReportData = {
  name: "revenue",
  from: "2026-12-01",
  to: "2026-12-04",
  columns: ["day", "note", "net_revenue_etb"],
  rows: [
    ["2026-12-01", "=SUM(A1:A2)", "1500.00"],
    ["2026-12-02", "Cash, \"verified\"", "250.50"],
  ],
  totals: {
    net_revenue_etb: "1750.50",
  },
};

describe("Reports service & exporters", () => {
  it("formats ETB monetary amounts accurately via integer cents", () => {
    expect(decimalToCents("1500.00")).toBe(150000);
    expect(decimalToCents(null)).toBe(0);
    expect(formatMoneyCents(150000 - 25050)).toBe("1249.50");
  });

  it("neutralizes CSV formula injection and escapes quotes/commas per RFC 4180", () => {
    expect(escapeCsvCell("=CMD()")).toBe("'=CMD()");
    expect(escapeCsvCell("+1+2")).toBe("'+1+2");
    expect(escapeCsvCell("-100")).toBe("'-100");
    expect(escapeCsvCell("@SUM")).toBe("'@SUM");
    expect(escapeCsvCell("a,b")).toBe('"a,b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell(null)).toBe("");

    const csv = formatReportCsv(sampleReport);
    expect(csv).toContain("day,note,net_revenue_etb");
    expect(csv).toContain("2026-12-01,'=SUM(A1:A2),1500.00");
    expect(csv).toContain('2026-12-02,"Cash, ""verified""",250.50');
  });

  it("generates valid XLSX and PDF buffers", async () => {
    const xlsxBuf = await formatReportXlsx(sampleReport);
    expect(Buffer.isBuffer(xlsxBuf)).toBe(true);
    expect(xlsxBuf.subarray(0, 2).toString("utf8")).toBe("PK");

    const pdfBuf = await formatReportPdf(sampleReport);
    expect(Buffer.isBuffer(pdfBuf)).toBe(true);
    expect(pdfBuf.subarray(0, 5).toString("utf8")).toBe("%PDF-");
  });
});
