import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { parseBigIntId } from "@/validators/users-staff";
import { getMemberBalance } from "@/services/members.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    await requirePermission(request, "payments.record");
    const { id } = await context.params;
    const memberId = parseBigIntId(id, "member ID");
    const balance = await getMemberBalance(memberId);
    return ok(balance, "Member balance retrieved");
  }
);
