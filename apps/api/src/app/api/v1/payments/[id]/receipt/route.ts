import { NextRequest, NextResponse } from "next/server";
import { withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { formatPaymentReceiptPdf } from "@/lib/payments/receipt-pdf";
import { parseBigIntId } from "@/validators/users-staff";
import { getPaymentReceipt } from "@/services/payments.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { id } = await context.params;
    const paymentId = parseBigIntId(id, "payment ID");
    const receipt = await getPaymentReceipt(paymentId, auth);
    const pdfBuffer = await formatPaymentReceiptPdf(receipt);
    const safeReceiptNo = receipt.receiptNo.replace(/[^a-zA-Z0-9_-]/g, "");

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="receipt-${safeReceiptNo || paymentId.toString()}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  }
);
