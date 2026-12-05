import { describe, it, expect } from "vitest";
import { formatPaymentReceiptPdf } from "@/lib/payments/receipt-pdf";

describe("formatPaymentReceiptPdf", () => {
  it("generates a valid PDF buffer with %PDF- magic header", async () => {
    const buffer = await formatPaymentReceiptPdf({
      receiptNo: "10042",
      issuedAt: new Date("2026-12-04T08:00:00.000Z"),
      status: "verified",
      gym: {
        name: "Addis Test Gym",
        phone: "+251911000000",
        email: "info@gym.test",
        address: "Bole, Addis Ababa",
        currency: "ETB",
      },
      payment: {
        id: "42",
        memberName: "Abebe Kebede",
        membershipCode: "GYM-000042",
        planName: "Monthly Standard",
        paymentType: "membership",
        method: "cash",
        amount: "1500.00",
        refundedAmount: "0.00",
        currency: "ETB",
        referenceNo: "REF-10042",
        note: null,
        recordedBy: { id: "1", fullName: "Receptionist" },
        verifiedBy: { id: "2", fullName: "Owner" },
      },
      membershipBalance: {
        priceCharged: "1500.00",
        prepaidAmount: "0.00",
        collected: "1500.00",
        awaitingVerification: "0.00",
        outstanding: "0.00",
        notYetPaid: "0.00",
      },
    });

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(200);
    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });
});
