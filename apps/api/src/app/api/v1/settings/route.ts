import { NextRequest } from "next/server";
import { getClientMetadata, parseJsonBody } from "@/lib/http/request";
import { ok, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { updateSettingsSchema } from "@/validators/admin";
import { getSettings, updateSettings } from "@/services/admin.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requirePermission(request, "settings.manage");
  const settings = await getSettings();
  return ok(settings, "Gym settings retrieved");
});

export const PATCH = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "settings.manage");
  const body = await parseJsonBody(request, updateSettingsSchema);
  const meta = getClientMetadata(request);
  const settings = await updateSettings(body, auth, meta);
  return ok(settings, "Gym settings updated");
});
