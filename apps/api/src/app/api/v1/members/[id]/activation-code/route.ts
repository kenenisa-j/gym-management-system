import { NextRequest, NextResponse } from "next/server";
import { getClientMetadata } from "@/lib/http/request";
import { withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { parseBigIntId } from "@/validators/users-staff";
import { resendMemberActivationCode } from "@/services/members.service";

export const POST = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const auth = await requirePermission(request, "members.write");
    const { id } = await context.params;
    const memberId = parseBigIntId(id, "member ID");
    const meta = getClientMetadata(request);

    checkRateLimit({
      key: `member-activation:${meta.ipAddress ?? "unknown"}:${memberId.toString()}`,
      limit: 5,
      windowMs: 15 * 60 * 1000,
    });

    await resendMemberActivationCode(memberId, auth, meta);
    return new NextResponse(null, { status: 202 });
  }
);
