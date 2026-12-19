import { en } from "@/messages/en";

export const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024;

export const ALLOWED_UPLOAD_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export const FILE_UPLOAD_PURPOSES = [
  "payment_proof",
  "expense_receipt",
  "avatar",
  "logo",
] as const;

export type FileUploadPurpose = (typeof FILE_UPLOAD_PURPOSES)[number];
export type AllowedUploadMimeType = (typeof ALLOWED_UPLOAD_MIME_TYPES)[number];

export interface UploadedFileMetadata {
  id: string;
  purpose: FileUploadPurpose;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

const MIME_BY_EXTENSION: Record<string, AllowedUploadMimeType> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

/**
 * Resolves the effective MIME type from `file.type` or filename extension fallback.
 */
export function resolveUploadMimeType(file: {
  type?: string;
  name?: string;
}): string {
  const declared = file.type?.trim().toLowerCase() ?? "";
  if (declared.length > 0) {
    return declared;
  }
  const lowerName = file.name?.trim().toLowerCase() ?? "";
  const dotIndex = lowerName.lastIndexOf(".");
  if (dotIndex >= 0) {
    const ext = lowerName.slice(dotIndex);
    if (ext in MIME_BY_EXTENSION) {
      return MIME_BY_EXTENSION[ext];
    }
  }
  return "";
}

/**
 * Validates file type (JPEG, PNG, WebP, PDF) and 5 MB limit matching `apps/api` `/files`.
 */
export function validateUploadFile(file: {
  size: number;
  type?: string;
  name?: string;
}): { valid: true; mimeType: AllowedUploadMimeType } | { valid: false; error: string } {
  const mimeType = resolveUploadMimeType(file);
  if (
    !ALLOWED_UPLOAD_MIME_TYPES.includes(mimeType as AllowedUploadMimeType)
  ) {
    return { valid: false, error: en.ui.fileUpload.invalidTypeError };
  }

  if (file.size <= 0 || file.size > MAX_UPLOAD_SIZE_BYTES) {
    return { valid: false, error: en.ui.fileUpload.fileTooLargeError };
  }

  return { valid: true, mimeType: mimeType as AllowedUploadMimeType };
}

/**
 * Formats byte sizes for display (e.g. "245 KB", "1.4 MB").
 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return en.ui.common.emptyValue;
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface UploadProxyResponse {
  success?: boolean;
  message?: string;
  data?: UploadedFileMetadata;
}

/**
 * Uploads a validated file via `/api/proxy/files` using `multipart/form-data`.
 */
export async function uploadFileViaProxy(
  file: File,
  purpose: FileUploadPurpose,
): Promise<UploadedFileMetadata> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("purpose", purpose);

  const response = await fetch("/api/proxy/files", {
    method: "POST",
    body: formData,
  });

  const payload = (await response.json().catch(() => null)) as
    | UploadProxyResponse
    | null;

  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(payload?.message ?? en.ui.fileUpload.uploadFailedError);
  }

  return payload.data;
}
