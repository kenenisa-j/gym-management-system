import { describe, it, expect } from "vitest";
import {
  REPORT_NAMES,
  reportNameSchema,
  resolveReportDateRange,
  runReportQuerySchema,
} from "@/validators/reports";

describe("Reports validators", () => {
  it("accepts all 11 OpenAPI report names and rejects unknown names", () => {
    expect(REPORT_NAMES).toHaveLength(11);
    for (const name of REPORT_NAMES) {
      expect(reportNameSchema.parse(name)).toBe(name);
    }
    expect(() => reportNameSchema.parse("unknown-report")).toThrow();
  });

  it("validates format defaults, export formats, date formats, and to >= from", () => {
    const defaults = runReportQuerySchema.parse({});
    expect(defaults.format).toBe("json");
    expect(defaults.from).toBeUndefined();
    expect(defaults.to).toBeUndefined();

    for (const fmt of ["json", "csv", "xlsx", "pdf"] as const) {
      expect(
        runReportQuerySchema.parse({
          from: "2026-11-01",
          to: "2026-11-30",
          format: fmt,
        }).format
      ).toBe(fmt);
    }

    expect(() => runReportQuerySchema.parse({ format: "xml" })).toThrow();
    expect(() =>
      runReportQuerySchema.parse({ from: "2026-02-30" })
    ).toThrow(/valid YYYY-MM-DD/i);
    expect(() =>
      runReportQuerySchema.parse({
        from: "2026-12-10",
        to: "2026-12-01",
      })
    ).toThrow(/to date/i);
  });

  it("resolves default current-month date range in Africa/Addis_Ababa", () => {
    // 2026-12-04T22:30:00Z is 2026-12-05T01:30:00+03:00 in Addis Ababa
    const addisDec5 = new Date("2026-12-04T22:30:00.000Z");
    expect(resolveReportDateRange(undefined, undefined, addisDec5)).toEqual({
      from: "2026-12-01",
      to: "2026-12-05",
    });

    expect(resolveReportDateRange(undefined, "2026-10-15", addisDec5)).toEqual({
      from: "2026-10-01",
      to: "2026-10-15",
    });
  });
});
