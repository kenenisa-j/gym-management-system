import ExcelJS from "exceljs";
import { z } from "zod";
import { AppError, ValidationError } from "@/lib/errors/app-error";

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMPORT_ROWS = 1000;

export const IMPORT_COLUMNS = [
  "full_name",
  "phone",
  "email",
  "gender",
  "date_of_birth",
  "address",
  "preferred_language",
  "plan_name",
  "start_date",
  "prepaid_amount",
] as const;

export const listImportsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    page_size: z.coerce.number().int().min(1).max(100).optional(),
  })
  .transform((d) => ({
    page: d.page,
    limit: d.limit ?? d.page_size ?? 20,
  }));

export function normalizeEthiopianPhone(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s\-()]/g, "");
  if (!cleaned) return null;

  let normalized = cleaned;
  if (/^0[79]\d{8}$/.test(cleaned)) {
    normalized = `+251${cleaned.slice(1)}`;
  } else if (/^[79]\d{8}$/.test(cleaned)) {
    normalized = `+251${cleaned}`;
  } else if (/^251[79]\d{8}$/.test(cleaned)) {
    normalized = `+${cleaned}`;
  }

  if (!/^\+[1-9][0-9]{7,14}$/.test(normalized)) {
    return null;
  }
  return normalized;
}

export type ParsedImportRow = {
  rowNumber: number;
  raw: Record<string, string | null>;
};

function isZipMagic(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

export function detectImportFileType(
  fileName: string,
  buffer: Buffer
): "xlsx" | "csv" {
  if (buffer.length === 0) {
    throw new AppError("Uploaded file is empty", 400, "VALIDATION_ERROR");
  }
  if (buffer.length > MAX_IMPORT_BYTES) {
    throw new AppError(
      "Import file exceeds maximum allowed size of 5 MB",
      400,
      "FILE_TOO_LARGE"
    );
  }

  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith(".xlsx")) {
    if (!isZipMagic(buffer)) {
      throw new AppError(
        "Invalid XLSX file content",
        400,
        "FILE_TYPE_NOT_ALLOWED"
      );
    }
    return "xlsx";
  }

  if (lower.endsWith(".csv")) {
    if (buffer.includes(0x00) || isZipMagic(buffer)) {
      throw new AppError(
        "Invalid CSV file content",
        400,
        "FILE_TYPE_NOT_ALLOWED"
      );
    }
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
      throw new AppError(
        "CSV file must be valid UTF-8 text",
        400,
        "FILE_TYPE_NOT_ALLOWED"
      );
    }
    return "csv";
  }

  throw new AppError(
    "Only .xlsx and .csv import files are supported",
    400,
    "FILE_TYPE_NOT_ALLOWED"
  );
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

export function parseCsvBuffer(buffer: Buffer): ParsedImportRow[] {
  const text = new TextDecoder("utf-8", { fatal: true })
    .decode(buffer)
    .replace(/^\uFEFF/, "");

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    throw new ValidationError(
      "CSV file must include a header row and at least one data row"
    );
  }

  const headers = parseCsvLine(lines[0]!).map((h) => h.trim().toLowerCase());
  const dataLines = lines.slice(1);
  if (dataLines.length > MAX_IMPORT_ROWS) {
    throw new ValidationError(
      `Import file exceeds the maximum of ${MAX_IMPORT_ROWS} rows`
    );
  }

  return dataLines.map((line, idx) => {
    const values = parseCsvLine(line);
    const raw: Record<string, string | null> = {};
    for (const col of IMPORT_COLUMNS) {
      const colIdx = headers.indexOf(col);
      const val = colIdx >= 0 ? (values[colIdx] ?? "").trim() : "";
      raw[col] = val.length > 0 ? val : null;
    }
    return { rowNumber: idx + 2, raw };
  });
}

function cellToString(cell: ExcelJS.Cell): string | null {
  const val = cell.value;
  if (val === null || val === undefined) return null;

  if (typeof val === "object" && "formula" in val) {
    throw new ValidationError(
      `Formula cell at ${cell.address} is not supported in import files`
    );
  }

  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }

  if (typeof val === "object" && "richText" in val && Array.isArray(val.richText)) {
    const text = val.richText.map((r) => r.text).join("").trim();
    return text.length > 0 ? text : null;
  }

  if (typeof val === "object" && "text" in val && typeof val.text === "string") {
    const text = val.text.trim();
    return text.length > 0 ? text : null;
  }

  const str = String(val).trim();
  return str.length > 0 ? str : null;
}

export async function parseXlsxBuffer(
  buffer: Buffer
): Promise<ParsedImportRow[]> {
  const workbook = new ExcelJS.Workbook();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await workbook.xlsx.load(buffer as any);

  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount < 2) {
    throw new ValidationError(
      "XLSX file must include a header row and at least one data row"
    );
  }

  const headerRow = sheet.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    const text = cellToString(cell);
    headers[colNumber] = text ? text.toLowerCase() : "";
  });

  const rows: ParsedImportRow[] = [];
  for (let r = 2; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const raw: Record<string, string | null> = {};
    let hasAnyValue = false;

    for (const col of IMPORT_COLUMNS) {
      const colNumber = headers.indexOf(col);
      if (colNumber > 0) {
        const str = cellToString(row.getCell(colNumber));
        raw[col] = str;
        if (str !== null) hasAnyValue = true;
      } else {
        raw[col] = null;
      }
    }

    if (!hasAnyValue) continue;
    rows.push({ rowNumber: r, raw });
    if (rows.length > MAX_IMPORT_ROWS) {
      throw new ValidationError(
        `Import file exceeds the maximum of ${MAX_IMPORT_ROWS} rows`
      );
    }
  }

  if (rows.length === 0) {
    throw new ValidationError("XLSX file contains no data rows");
  }

  return rows;
}
