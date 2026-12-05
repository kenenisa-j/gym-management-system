import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import {
  detectImportFileType,
  listImportsQuerySchema,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  normalizeEthiopianPhone,
  parseCsvBuffer,
  parseXlsxBuffer,
} from "@/validators/imports";

describe("Module 21: Bulk import validators & parsers", () => {
  it("normalizes Ethiopian phone formats to +251", () => {
    expect(normalizeEthiopianPhone("0911234567")).toBe("+251911234567");
    expect(normalizeEthiopianPhone("911234567")).toBe("+251911234567");
    expect(normalizeEthiopianPhone("0711234567")).toBe("+251711234567");
    expect(normalizeEthiopianPhone("+251 911-234-567")).toBe("+251911234567");
    expect(normalizeEthiopianPhone("12345")).toBeNull();
    expect(normalizeEthiopianPhone("")).toBeNull();
  });

  it("validates file size and magic bytes", () => {
    expect(
      detectImportFileType("members.xlsx", Buffer.from([0x50, 0x4b, 0x03, 0x04]))
    ).toBe("xlsx");
    expect(
      detectImportFileType(
        "members.csv",
        Buffer.from("full_name,phone\nAbebe,0911234567\n", "utf8")
      )
    ).toBe("csv");

    expect(() =>
      detectImportFileType("members.xlsx", Buffer.from("not a zip", "utf8"))
    ).toThrow(/Invalid XLSX/i);
    expect(() =>
      detectImportFileType("members.exe", Buffer.from("MZ...", "utf8"))
    ).toThrow(/Only .xlsx and .csv/i);
    expect(() =>
      detectImportFileType("members.csv", Buffer.alloc(MAX_IMPORT_BYTES + 1, 0x61))
    ).toThrow(/5 MB/i);
  });

  it("parses CSV buffers and enforces row limits", () => {
    const csv = Buffer.from(
      'full_name,phone,email,address\n"Abebe, K.",0911234567,a@test.com,"Bole, AA"\n',
      "utf8"
    );
    const rows = parseCsvBuffer(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.raw.full_name).toBe("Abebe, K.");
    expect(rows[0]!.raw.address).toBe("Bole, AA");

    const tooManyLines = [
      "full_name,phone",
      ...Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `User ${i},0911000000`),
    ].join("\n");
    expect(() => parseCsvBuffer(Buffer.from(tooManyLines, "utf8"))).toThrow(
      /maximum of 1000/i
    );
  });

  it("parses XLSX buffers and rejects formula cells", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Members");
    ws.addRow(["full_name", "phone"]);
    ws.addRow(["Abebe Kebede", "0911234567"]);
    const okBuf = Buffer.from(await wb.xlsx.writeBuffer());
    const parsed = await parseXlsxBuffer(okBuf);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]!.raw.full_name).toBe("Abebe Kebede");

    const wbFormula = new ExcelJS.Workbook();
    const wsFormula = wbFormula.addWorksheet("Members");
    wsFormula.addRow(["full_name", "phone"]);
    wsFormula.addRow([{ formula: "1+1" }, "0911234567"]);
    const formulaBuf = Buffer.from(await wbFormula.xlsx.writeBuffer());
    await expect(parseXlsxBuffer(formulaBuf)).rejects.toThrow(/Formula cell/i);
  });

  it("validates listImportsQuerySchema pagination", () => {
    const q = listImportsQuerySchema.parse({ page: "2", page_size: "15" });
    expect(q.page).toBe(2);
    expect(q.limit).toBe(15);
  });
});
