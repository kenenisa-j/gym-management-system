import { describe, expect, it } from "vitest";
import {
    moneyStringToCents,
    validateRecordPaymentInput,
    validateRefundInput,
} from "@/lib/payments/helpers";

describe("payment validation helpers", () => {
    it("converts ETB money strings to exact BigInt cents", () => {
        expect(moneyStringToCents("1500.00")).toBe(BigInt(150000));
        expect(moneyStringToCents("0.01")).toBe(BigInt(1));
        expect(moneyStringToCents("0")).toBeNull();
    });

    it("requires referenceNo for bank transfer and Telebirr", () => {
        const errors = validateRecordPaymentInput({
            paymentType: "membership",
            method: "telebirr",
            amount: "1500.00",
            memberId: "1",
            membershipId: "2",
            referenceNo: "",
        });
        expect(errors.referenceNo).toBeDefined();
    });

    it("requires note for product sales", () => {
        const errors = validateRecordPaymentInput({
            paymentType: "product_sale",
            method: "cash",
            amount: "250.00",
            note: "   ",
        });
        expect(errors.note).toBeDefined();
    });

    it("rejects refunds exceeding remaining refundable amount", () => {
        const tooHigh = validateRefundInput({
            amount: "600.00",
            refundableAmount: "500.00",
            reason: "Partial refund",
        });
        expect(tooHigh.amount).toBeDefined();

        const valid = validateRefundInput({
            amount: "500.00",
            refundableAmount: "500.00",
            reason: "Full refund",
        });
        expect(Object.keys(valid)).toHaveLength(0);
    });
});