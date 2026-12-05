import { describe, it, expect } from "vitest";
import {
  createPlanSchema,
  createSpecialOfferSchema,
  planTranslationLangSchema,
  updatePlanSchema,
} from "@/validators/plans";

describe("Membership Plans validators", () => {
  it("validates valid plan creation and rejects invalid pricing or duration", () => {
    const valid = createPlanSchema.parse({
      name: "Monthly Gold",
      durationDays: 30,
      price: 2500,
      benefits: ["Full gym access", "Locker"],
    });
    expect(valid.price).toBe(2500);
    expect(valid.durationDays).toBe(30);

    expect(() =>
      createPlanSchema.parse({ name: "Bad Price", durationDays: 30, price: -10 })
    ).toThrow();

    expect(() =>
      createPlanSchema.parse({ name: "Bad Days", durationDays: 0, price: 100 })
    ).toThrow();
  });

  it("rejects empty plan updates", () => {
    expect(() => updatePlanSchema.parse({})).toThrow(/at least one field/i);
  });

  it("restricts plan translations to am and om", () => {
    expect(planTranslationLangSchema.parse("am")).toBe("am");
    expect(planTranslationLangSchema.parse("om")).toBe("om");
    expect(() => planTranslationLangSchema.parse("en")).toThrow();
  });

  it("validates special offers (exactly one discount type and ordered dates)", () => {
    const valid = createSpecialOfferSchema.parse({
      name: "New Year 20% Off",
      discountPercent: 20,
      startsOn: "2026-01-01",
      endsOn: "2026-01-31",
    });
    expect(valid.discountPercent).toBe(20);

    // Both discounts provided
    expect(() =>
      createSpecialOfferSchema.parse({
        name: "Invalid",
        discountPercent: 10,
        discountAmount: 100,
        startsOn: "2026-01-01",
        endsOn: "2026-01-31",
      })
    ).toThrow(/not both/i);

    // Neither discount provided
    expect(() =>
      createSpecialOfferSchema.parse({
        name: "Invalid",
        startsOn: "2026-01-01",
        endsOn: "2026-01-31",
      })
    ).toThrow();

    // endsOn before startsOn
    expect(() =>
      createSpecialOfferSchema.parse({
        name: "Invalid Dates",
        discountAmount: 200,
        startsOn: "2026-02-10",
        endsOn: "2026-02-01",
      })
    ).toThrow(/endsOn/i);
  });
});
