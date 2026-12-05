import { NextRequest } from "next/server";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requireAnyPermission } from "@/lib/auth/guards";
import { listExpiringMemberships } from "@/services/memberships.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requireAnyPermission(request, ["memberships.manage", "members.read"]);
  const rawDays = Number(request.nextUrl.searchParams.get("days") ?? "7");
  const days =
    Number.isInteger(rawDays) && rawDays >= 0 && rawDays <= 90 ? rawDays : 7;
  const expiring = await listExpiringMemberships(days);
  return ok({ expiring }, "Expiring memberships retrieved");
});
