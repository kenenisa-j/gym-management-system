import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";

export type ReportCell = string | number | boolean | null;

export interface ReportData {
  name: string;
  from: string;
  to: string;
  columns: string[];
  rows: ReportCell[][];
  totals: Record<string, string | number>;
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export function escapeCsvCell(value: ReportCell): string {
  if (value === null || value === undefined) {
    return "";
  }
  let str = String(value);
  if (FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatReportCsv(report: ReportData): string {
  const lines: string[] = [];
  lines.push(report.columns.map(escapeCsvCell).join(","));
  for (const row of report.rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

export async function formatReportXlsx(report: ReportData): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Gym Management System";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(report.name.slice(0, 31));
  sheet.addRow([`Report: ${report.name}`]);
  sheet.addRow([`Period: ${report.from} to ${report.to}`]);
  sheet.addRow([]);

  const headerRow = sheet.addRow(report.columns);
  headerRow.font = { bold: true };

  for (const row of report.rows) {
    sheet.addRow(row.map((cell) => (cell === null ? "" : cell)));
  }

  const totalEntries = Object.entries(report.totals);
  if (totalEntries.length > 0) {
    sheet.addRow([]);
    const totalsTitle = sheet.addRow(["Totals"]);
    totalsTitle.font = { bold: true };
    for (const [key, val] of totalEntries) {
      sheet.addRow([key, val]);
    }
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function formatReportPdf(report: ReportData): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: "A4" });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(16).text(`Gym Management Report: ${report.name}`);
    doc.moveDown(0.3);
    doc.fontSize(10).text(`Period: ${report.from} to ${report.to} (Africa/Addis_Ababa)`);
    doc.moveDown(0.8);

    doc.fontSize(9).text(report.columns.join(" | "), { underline: true });
    doc.moveDown(0.3);

    if (report.rows.length === 0) {
      doc.text("No records found for this period.");
    } else {
      for (const row of report.rows) {
        doc.text(
          row.map((cell) => (cell === null ? "-" : String(cell))).join(" | ")
        );
      }
    }

    const totalEntries = Object.entries(report.totals);
    if (totalEntries.length > 0) {
      doc.moveDown(0.8);
      doc.fontSize(11).text("Totals", { underline: true });
      doc.fontSize(9);
      for (const [key, val] of totalEntries) {
        doc.text(`${key}: ${val}`);
      }
    }

    doc.end();
  });
}
