import { NextRequest } from "next/server";
import { ValidationError } from "@/lib/errors/app-error";
import { created, withErrorHandling } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/guards";
import { filePurposeSchema } from "@/validators/files";
import { uploadFile } from "@/services/files.service";

export const POST = withErrorHandling(async (request: NextRequest) => {
  const auth = await requireAuth(request);

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    throw new ValidationError("Request must be valid multipart/form-data");
  }

  const rawFile = formData.get("file");
  const rawPurpose = formData.get("purpose");

  if (!(rawFile instanceof Blob)) {
    throw new ValidationError("file field is required");
  }

  const purpose = filePurposeSchema.parse(
    typeof rawPurpose === "string" ? rawPurpose.trim() : rawPurpose
  );

  const arrayBuffer = await rawFile.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const fileObject = await uploadFile(
    {
      buffer,
      declaredMimeType: rawFile.type || null,
      purpose,
    },
    auth
  );

  return created(fileObject, "File uploaded");
});
