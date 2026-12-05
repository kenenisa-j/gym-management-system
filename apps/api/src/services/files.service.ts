import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import {
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from "@/lib/errors/app-error";
import {
  signFileDownloadToken,
  verifyFileDownloadToken,
} from "@/lib/security/tokens";
import { getFileStorage } from "@/lib/storage/file-storage";
import { validateUploadedFile } from "@/lib/storage/file-validation";
import { FilePurpose } from "@/validators/files";

const FILE_URL_TTL_SECONDS = 600; // 10 minutes

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

function canAccessFile(
  file: { uploaded_by: bigint; purpose: FilePurpose },
  actor: AuthContext
): boolean {
  if (file.uploaded_by === actor.userId) {
    return true;
  }

  switch (file.purpose) {
    case "avatar":
    case "logo":
      return true;
    case "payment_proof":
      return (
        actor.permissions.has("payments.read") ||
        actor.permissions.has("payments.verify") ||
        actor.permissions.has("payments.record")
      );
    case "expense_receipt":
      return (
        actor.permissions.has("expenses.manage") ||
        actor.permissions.has("finance.view")
      );
  }
}

export async function uploadFile(
  params: {
    buffer: Buffer;
    declaredMimeType?: string | null;
    purpose: FilePurpose;
  },
  actor: AuthContext
) {
  const mimeType = validateUploadedFile(
    params.buffer,
    params.declaredMimeType
  );
  const ext = EXT_BY_MIME[mimeType] ?? "bin";
  const storageKey = `${params.purpose}/${crypto.randomUUID()}.${ext}`;

  const storage = getFileStorage();
  await storage.save(storageKey, params.buffer, mimeType);

  try {
    const record = await prisma.files.create({
      data: {
        uploaded_by: actor.userId,
        purpose: params.purpose,
        mime_type: mimeType,
        size_bytes: params.buffer.length,
        storage_key: storageKey,
      },
    });

    return {
      id: record.id.toString(),
      purpose: record.purpose,
      mime_type: record.mime_type,
      size_bytes: record.size_bytes,
      created_at: record.created_at,
    };
  } catch (err) {
    await storage.delete(storageKey);
    throw err;
  }
}

export async function getSignedFileUrl(
  fileId: bigint,
  baseOrigin: string,
  actor: AuthContext
) {
  const file = await prisma.files.findUnique({
    where: { id: fileId },
    select: {
      id: true,
      uploaded_by: true,
      purpose: true,
    },
  });

  if (!file) {
    throw new NotFoundError("File not found");
  }

  if (!canAccessFile(file, actor)) {
    throw new ForbiddenError("You do not have permission to access this file");
  }

  const expiresAtEpochSec =
    Math.floor(Date.now() / 1000) + FILE_URL_TTL_SECONDS;
  const sig = signFileDownloadToken(file.id.toString(), expiresAtEpochSec);
  const cleanOrigin = baseOrigin.replace(/\/+$/, "");

  return {
    url: `${cleanOrigin}/api/v1/files/${file.id.toString()}/content?expires=${expiresAtEpochSec}&sig=${encodeURIComponent(sig)}`,
    expires_at: new Date(expiresAtEpochSec * 1000),
  };
}

export async function readSignedFileContent(
  fileId: bigint,
  expiresParam: string | null,
  sigParam: string | null
) {
  const expiresEpoch = Number(expiresParam);
  if (
    !expiresParam ||
    !sigParam ||
    !Number.isInteger(expiresEpoch) ||
    !verifyFileDownloadToken(fileId.toString(), expiresEpoch, sigParam)
  ) {
    throw new UnauthorizedError(
      "File download link is invalid or has expired",
      "INVALID_FILE_SIGNATURE"
    );
  }

  const file = await prisma.files.findUnique({
    where: { id: fileId },
    select: {
      id: true,
      mime_type: true,
      storage_key: true,
    },
  });

  if (!file) {
    throw new NotFoundError("File not found");
  }

  const data = await getFileStorage().read(file.storage_key);
  return {
    data,
    mimeType: file.mime_type,
  };
}
