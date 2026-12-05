import { AppError } from "@/lib/errors/app-error";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export type AllowedMimeType =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "application/pdf";

export function detectAllowedMimeFromBytes(
  buffer: Buffer
): AllowedMimeType | null {
  if (buffer.length < 5) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  // PDF: %PDF-
  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return "application/pdf";
  }

  return null;
}

export function validateUploadedFile(
  buffer: Buffer,
  declaredMimeType?: string | null
): AllowedMimeType {
  if (buffer.length === 0) {
    throw new AppError("Uploaded file is empty", 400, "VALIDATION_ERROR");
  }

  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new AppError(
      "File exceeds maximum allowed size of 5 MB",
      400,
      "FILE_TOO_LARGE"
    );
  }

  const detected = detectAllowedMimeFromBytes(buffer);
  if (!detected) {
    throw new AppError(
      "File type not allowed. Only JPEG, PNG, WebP, and PDF are supported",
      400,
      "FILE_TYPE_NOT_ALLOWED"
    );
  }

  const normalizedDeclared = declaredMimeType?.trim().toLowerCase();
  if (
    normalizedDeclared &&
    normalizedDeclared !== "application/octet-stream" &&
    normalizedDeclared !== detected
  ) {
    throw new AppError(
      "Declared MIME type does not match file contents",
      400,
      "FILE_TYPE_NOT_ALLOWED"
    );
  }

  return detected;
}
