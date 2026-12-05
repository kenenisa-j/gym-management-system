import fs from "node:fs/promises";
import path from "node:path";
import { InternalServerError } from "@/lib/errors/app-error";

export interface FileStorageProvider {
  save(storageKey: string, data: Buffer, mimeType: string): Promise<void>;
  read(storageKey: string): Promise<Buffer>;
  delete(storageKey: string): Promise<void>;
}

export function getPrivateStorageRoot(): string {
  const configured = process.env.FILE_STORAGE_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  if (process.env.NODE_ENV === "production") {
    throw new InternalServerError(
      "FILE_STORAGE_DIR must be configured in production for persistent private file storage"
    );
  }
  return path.resolve(process.cwd(), ".storage", "files");
}

function resolveSafePath(root: string, storageKey: string): string {
  const cleanKey = storageKey.replace(/^\/+/, "");
  const resolved = path.resolve(root, cleanKey);
  const rootWithSep = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (!resolved.startsWith(rootWithSep)) {
    throw new InternalServerError("Invalid storage key path");
  }
  return resolved;
}

export class LocalPrivateFileStorage implements FileStorageProvider {
  async save(
    storageKey: string,
    data: Buffer,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _mimeType: string
  ): Promise<void> {
    const root = getPrivateStorageRoot();
    const target = resolveSafePath(root, storageKey);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, data, { flag: "wx" });
  }

  async read(storageKey: string): Promise<Buffer> {
    const root = getPrivateStorageRoot();
    const target = resolveSafePath(root, storageKey);
    return fs.readFile(target);
  }

  async delete(storageKey: string): Promise<void> {
    const root = getPrivateStorageRoot();
    const target = resolveSafePath(root, storageKey);
    try {
      await fs.unlink(target);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
        throw err;
      }
    }
  }
}

let storageInstance: FileStorageProvider | null = null;

export function getFileStorage(): FileStorageProvider {
  if (!storageInstance) {
    storageInstance = new LocalPrivateFileStorage();
  }
  return storageInstance;
}
