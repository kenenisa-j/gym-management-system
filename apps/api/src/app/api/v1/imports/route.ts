import { NextRequest } from "next/server";
import { ValidationError } from "@/lib/errors/app-error";
import { parseQuery } from "@/lib/http/request";
import { created, paginated, withErrorHandling } from "@/lib/http/response";
import { requirePermission } from "@/lib/auth/guards";
import { listImportsQuerySchema } from "@/validators/imports";
import { listImports, previewImport } from "@/services/imports.service";

export const GET = withErrorHandling(async (request: NextRequest) => {
  await requirePermission(request, "members.import");
  const query = parseQuery(request, listImportsQuerySchema);
  const result = await listImports(query);
  return paginated(
    result.items,
    result.page,
    result.limit,
    result.total,
    "Import batches retrieved"
  );
});

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requirePermission(request, "members.import");

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    throw new ValidationError("Request must be valid multipart/form-data");
  }

  const rawFile = formData.get("file");
  if (!(rawFile instanceof Blob)) {
    throw new ValidationError("file field is required");
  }

  const fileName =
    rawFile instanceof File && rawFile.name ? rawFile.name : "import.csv";
  const buffer = Buffer.from(await rawFile.arrayBuffer());

  const preview = await previewImport({ fileName, buffer }, auth);
  return created(preview, "Import preview created");
});
