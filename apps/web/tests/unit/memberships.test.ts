import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api/errors";
import {
    addDaysToIsoDate,
    formatOverlapErrorMessage,
    getDefaultRenewalStartDate,
    normalizeNonNegativeMoneyString,
    toApiMoneyNumber,
} from "@/lib/memberships/helpers";

describe("membership helpers", () => {
    it("adds calendar days safely across month and year boundaries", () => {
        expect(addDaysToIsoDate("2026-12-31", 1)).toBe("2027-01-01");
        expect(addDaysToIsoDate("2026-01-31", 1)).toBe("2026-02-01");
    });

    it("computes default renewal start date per business rule", () => {
        expect(getDefaultRenewalStartDate("2026-12-25", "2026-12-19")).toBe(
            "2026-12-26",
        );
        expect(getDefaultRenewalStartDate("2026-12-19", "2026-12-19")).toBe(
            "2026-12-20",
        );
        expect(getDefaultRenewalStartDate("2026-12-10", "2026-12-19")).toBe(
            "2026-12-19",
        );
    });

    it("normalizes non-negative ETB money strings and converts cleanly at boundary", () => {
        expect(normalizeNonNegativeMoneyString("0")).toBe("0.00");
        expect(normalizeNonNegativeMoneyString("1,500.5")).toBe("1500.50");
        expect(normalizeNonNegativeMoneyString("-5")).toBeNull();
        expect(normalizeNonNegativeMoneyString("12.345")).toBeNull();
        expect(toApiMoneyNumber("1500.50")).toBe(1500.5);
    });

    it("formats overlap conflict date ranges clearly", () => {
        const err = new ApiClientError({
            status: 409,
            code: "MEMBERSHIP_OVERLAP",
            message: "Overlap detected",
            details: {
                conflicts: [
                    {
                        startDate: "2026-12-01T00:00:00.000Z",
                        endDate: "2026-12-31T00:00:00.000Z",
                    },
                ],
            },
        });
        expect(formatOverlapErrorMessage(err)).toContain("2026-12-01 – 2026-12-31");
    });
});