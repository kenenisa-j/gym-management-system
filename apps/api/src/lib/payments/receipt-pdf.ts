import PDFDocument from "pdfkit";

export interface PaymentReceiptPdfInput {
  receiptNo: string;
  issuedAt: Date;
  status: string;
  gym: {
    name: string;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    currency: string;
  };
  payment: {
    id: string;
    memberName: string | null;
    membershipCode: string | null;
    planName: string | null;
    paymentType: string;
    method: string;
    amount: string;
    refundedAmount: string;
    currency: string;
    referenceNo: string | null;
    note: string | null;
    recordedBy: { id: string; fullName: string };
    verifiedBy: { id: string; fullName: string } | null;
  };
  membershipBalance: {
    priceCharged: unknown;
    prepaidAmount: unknown;
    collected: unknown;
    awaitingVerification: unknown;
    outstanding: unknown;
    notYetPaid: unknown;
  } | null;
}

export async function formatPaymentReceiptPdf(
  receipt: PaymentReceiptPdfInput
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: "A4" });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(18).text(receipt.gym.name);
    doc.fontSize(9);
    if (receipt.gym.address) doc.text(receipt.gym.address);
    const contactParts = [receipt.gym.phone, receipt.gym.email].filter(Boolean);
    if (contactParts.length > 0) doc.text(contactParts.join(" | "));
    doc.moveDown(0.8);

    doc.fontSize(14).text(`Payment Receipt #${receipt.receiptNo}`, {
      underline: true,
    });
    doc.moveDown(0.4);
    doc.fontSize(10);
    doc.text(`Issued At: ${receipt.issuedAt.toISOString()}`);
    doc.text(`Status: ${receipt.status.toUpperCase()}`);
    doc.text(`Payment ID: ${receipt.payment.id}`);
    doc.moveDown(0.6);

    doc.fontSize(11).text("Member & Plan", { underline: true });
    doc.fontSize(10);
    doc.text(`Member: ${receipt.payment.memberName ?? "-"}`);
    doc.text(`Membership Code: ${receipt.payment.membershipCode ?? "-"}`);
    doc.text(`Plan: ${receipt.payment.planName ?? "-"}`);
    doc.moveDown(0.6);

    doc.fontSize(11).text("Payment Details", { underline: true });
    doc.fontSize(10);
    doc.text(`Type: ${receipt.payment.paymentType}`);
    doc.text(`Method: ${receipt.payment.method}`);
    doc.text(`Amount: ${receipt.payment.amount} ${receipt.payment.currency}`);
    if (Number(receipt.payment.refundedAmount) > 0) {
      doc.text(
        `Refunded: ${receipt.payment.refundedAmount} ${receipt.payment.currency}`
      );
    }
    if (receipt.payment.referenceNo) {
      doc.text(`Reference No: ${receipt.payment.referenceNo}`);
    }
    if (receipt.payment.note) {
      doc.text(`Note: ${receipt.payment.note}`);
    }
    doc.text(`Recorded By: ${receipt.payment.recordedBy.fullName}`);
    if (receipt.payment.verifiedBy) {
      doc.text(`Verified By: ${receipt.payment.verifiedBy.fullName}`);
    }

    if (receipt.membershipBalance) {
      const bal = receipt.membershipBalance;
      doc.moveDown(0.6);
      doc.fontSize(11).text("Membership Balance", { underline: true });
      doc.fontSize(10);
      doc.text(`Price Charged: ${String(bal.priceCharged ?? "0.00")} ${receipt.gym.currency}`);
      doc.text(`Prepaid Amount: ${String(bal.prepaidAmount ?? "0.00")} ${receipt.gym.currency}`);
      doc.text(`Collected: ${String(bal.collected ?? "0.00")} ${receipt.gym.currency}`);
      doc.text(
        `Awaiting Verification: ${String(bal.awaitingVerification ?? "0.00")} ${receipt.gym.currency}`
      );
      doc.text(`Outstanding: ${String(bal.outstanding ?? "0.00")} ${receipt.gym.currency}`);
      doc.text(`Not Yet Paid: ${String(bal.notYetPaid ?? "0.00")} ${receipt.gym.currency}`);
    }

    doc.end();
  });
}
