import { describe, it, expect } from "vitest";
import {
  createExpenseSchema,
  financeMonthlyQuerySchema,
  financeSummaryQuerySchema,
  listExpensesQuerySchema,
  listOutstandingQuerySchema,
  moneyAmountSchema,
  updateExpenseSchema,
  voidExpenseSchema,
} from "@/validators/finance";

describe("Finance validators", () => {
  it("validates moneyAmountSchema bounds and precision", () => {
    expect(moneyAmountSchema.parse("1250.50")).toBe("1250.50");
    expect(moneyAmountSchema.parse(500)).toBe("500");

    expect(() => moneyAmountSchema.parse("0")).toThrow();
    expect(() => moneyAmountSchema.parse("-10.00")).toThrow();
    expect(() => moneyAmountSchema.parse("12.345")).toThrow();
    expect(() => moneyAmountSchema.parse("10000000000.00")).toThrow();
  });

  it("validates expense list, create, update, and void schemas", () => {
    const listQ = listExpensesQuerySchema.parse({
      page: "2",
      page_size: "10",
      category: "electricity",
      from: "2026-01-01",
      to: "2026-01-31",
    });
    expect(listQ.page).toBe(2);
    expect(listQ.limit).toBe(10);
    expect(listQ.category).toBe("electricity");

    expect(() =>
      listExpensesQuerySchema.parse({ from: "2026-02-01", to: "2026-01-01" })
    ).toThrow();

    const created = createExpenseSchema.parse({
      category: "rent",
      amount: "25000.00",
      description: "December rent",
    });
    expect(created.category).toBe("rent");
    expect(created.amount).toBe("25000.00");

    expect(() => updateExpenseSchema.parse({})).toThrow();
    expect(() => voidExpenseSchema.parse({ reason: "x" })).toThrow();
    expect(voidExpenseSchema.parse({ reason: "Duplicate entry" }).reason).toBe(
      "Duplicate entry"
    );
  });

  it("validates finance summary, monthly, and outstanding query schemas", () => {
    const sumQ = financeSummaryQuerySchema.parse({
      from: "2026-01-01",
      to: "2026-12-31",
    });
    expect(sumQ.from).toBe("2026-01-01");

    expect(() =>
      financeSummaryQuerySchema.parse({ from: "2026-12-31", to: "2026-01-01" })
    ).toThrow();

    expect(financeMonthlyQuerySchema.parse({ year: "2026" }).year).toBe(2026);
    expect(() => financeMonthlyQuerySchema.parse({ year: "1999" })).toThrow();

    const outQ = listOutstandingQuerySchema.parse({ page: "1", page_size: "15" });
    expect(outQ.limit).toBe(15);
  });
});
