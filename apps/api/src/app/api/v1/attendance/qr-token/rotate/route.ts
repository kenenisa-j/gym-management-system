import { NextRequest } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { created, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { rotateGymQrToken } from "@/services/attendance.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "qr.manage");
  const meta = getClientMetadata(request);
  const qr = await rotateGymQrToken(auth, meta);
  return created({ qr }, "Gym QR token rotated");
});
