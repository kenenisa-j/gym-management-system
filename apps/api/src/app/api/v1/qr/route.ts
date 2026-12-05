import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { getActiveQrCode } from "@/services/attendance.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requirePermission(request, "qr.manage");
  const qr = await getActiveQrCode();
  return ok(qr, "Active QR code retrieved");
});
