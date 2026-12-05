import { describe, it, expect } from "vitest";
import { fromCents, toCents } from "@/lib/utils/money";
import {
  attachPaymentReceiptSchema,
  createRefundSchema,
  moneyAmountSchema,
  recordPaymentSchema,
  voidPaymentSchema,
} from "@/validators/payments";

describe("Money helpers & Payments/Refunds validators", () => {
  it("performs exact BigInt cents arithmetic without floating-point drift", () => {
    const a = toCents("0.10");
    const b = toCents("0.20");
    expect(fromCents(a + b)).toBe("0.30");
    expect(fromCents(toCents(1500) - toCents("499.99"))).toBe("1000.01");
    expect(() => toCents("12.345")).toThrow();
  });

  it("enforces payment method and payment type rules", () => {
    // Bank transfer without referenceNo rejected
    expect(() =>
      recordPaymentSchema.parse({
        memberId: "1",
        membershipId: "2",
        paymentType: "membership",
        method: "bank_transfer",
        amount: 500,
      })
    ).toThrow(/referenceNo/i);

    // Product sale without note rejected
    expect(() =>
      recordPaymentSchema.parse({
        paymentType: "product_sale",
        method: "cash",
        amount: 80,
      })
    ).toThrow(/note/i);

    // Zero/negative amount rejected
    expect(() =>
      recordPaymentSchema.parse({
        paymentType: "other",
        method: "cash",
        amount: 0,
      })
    ).toThrow();

    const valid = recordPaymentSchema.parse({
      memberId: "1",
      membershipId: "2",
      paymentType: "membership",
      method: "telebirr",
      amount: "1500.50",
      referenceNo: "TB-9999",
    });
    expect(valid.amount).toBe("1500.50");
  });

  it("validates void and refund schemas", () => {
    expect(() => voidPaymentSchema.parse({ reason: " " })).toThrow();
    expect(() =>
      createRefundSchema.parse({ paymentId: "1", amount: -5, reason: "Test" })
    ).toThrow();
  });

  it("enforces Decimal(12,2) upper bound on moneyAmountSchema", () => {
    expect(moneyAmountSchema.parse("9999999999.99")).toBe("9999999999.99");
    expect(() => moneyAmountSchema.parse("10000000000.00")).toThrow();
  });

  it("restricts attachPaymentReceiptSchema to HTTPS URLs and safe MIME types", () => {
    const valid = attachPaymentReceiptSchema.parse({
      fileUrl: "https://cdn.example.com/receipts/r1.jpg",
      mimeType: "image/jpeg",
    });
    expect(valid.mimeType).toBe("image/jpeg");

    expect(() =>
      attachPaymentReceiptSchema.parse({
        fileUrl: "http://169.254.169.254/latest/meta-data",
        mimeType: "image/png",
      })
    ).toThrow(/HTTPS/i);

    expect(() =>
      attachPaymentReceiptSchema.parse({
        fileUrl: "https://cdn.example.com/xss.svg",
        mimeType: "image/svg+xml",
      })
    ).toThrow();
  });
});
