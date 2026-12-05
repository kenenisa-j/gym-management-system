import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { getMemberAttendanceStats } from "@/services/attendance.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ memberId: string }> }
  ) => {
    const auth = await requireAuth(request);
    const { memberId: rawMemberId } = await context.params;
    const memberId = parseBigIntId(rawMemberId, "member ID");
    const stats = await getMemberAttendanceStats(memberId, auth);
    return ok({ stats }, "Member attendance stats retrieved");
  }
);
