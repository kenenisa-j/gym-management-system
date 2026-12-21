import { describe, expect, it } from "vitest";
import {
    computeBarPercent,
    getPeriodDateRange,
    isValidDateRange,
    normalizeMoneyString,
    signedMoneyToCents,
    validateExpenseForm,
} from "@/lib/finance/helpers";

const VALIDATION_MESSAGES = {
    categoryRequired: "category required",
    amountInvalid: "amount invalid",
    dateInvalid: "date invalid",
    descriptionTooLong: "description too long",
};

describe("finance helpers", () => {
    it("parses signed ETB amounts into BigInt cents accurately", () => {
        expect(signedMoneyToCents("1500.50")).toBe(BigInt(150050));
        expect(signedMoneyToCents("-2500.25")).toBe(BigInt(-250025));
        expect(signedMoneyToCents("0")).toBe(BigInt(0));
        expect(signedMoneyToCents("not-a-number")).toBe(BigInt(0));
    });

    it("computes quick period date ranges accurately", () => {
        // 2026-12-20 is a Sunday -> Monday start is 2026-12-14.
        expect(getPeriodDateRange("today", "2026-12-20")).toEqual({
            from: "2026-12-20",
            to: "2026-12-20",
        });
        expect(getPeriodDateRange("thisWeek", "2026-12-20")).toEqual({
            from: "2026-12-14",
            to: "2026-12-20",
        });
        expect(getPeriodDateRange("thisMonth", "2026-12-20")).toEqual({
            from: "2026-12-01",
            to: "2026-12-20",
        });
        expect(getPeriodDateRange("thisYear", "2026-12-20")).toEqual({
            from: "2026-01-01",
            to: "2026-12-20",
        });
    });

    it("validates expense form including singular equipment_purchase category", () => {
        expect(
            validateExpenseForm(
                {
                    category: "equipment_purchase",
                    amount: "4500.5",
                    spent_on: "2026-12-20",
                    description: "New dumbbells",
                },
                VALIDATION_MESSAGES,
            ),
        ).toEqual({});

        expect(normalizeMoneyString("4500.5")).toBe("4500.50");

        expect(
            validateExpenseForm(
                {
                    category: "equipment_purchases",
                    amount: "0.00",
                    spent_on: "20-12-2026",
                    description: "x".repeat(1001),
                },
                VALIDATION_MESSAGES,
            ),
        ).toEqual({
            category: "category required",
            amount: "amount invalid",
            spent_on: "date invalid",
            description: "description too long",
        });
    });

    it("computes integer CSS bar percentages and date range validity", () => {
        expect(computeBarPercent(BigInt(50000), BigInt(100000))).toBe(50);
        expect(computeBarPercent(BigInt(0), BigInt(100000))).toBe(0);
        expect(computeBarPercent(BigInt(100), BigInt(100000))).toBe(2);
        expect(isValidDateRange("2026-12-01", "2026-12-20")).toBe(true);
        expect(isValidDateRange("2026-12-21", "2026-12-20")).toBe(false);
    });
});