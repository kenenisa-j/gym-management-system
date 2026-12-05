import { describe, it, expect, afterEach } from "vitest";
import {
  getFileSigningSecret,
  signFileDownloadToken,
  verifyFileDownloadToken,
} from "@/lib/security/tokens";
import {
  MAX_UPLOAD_BYTES,
  validateUploadedFile,
} from "@/lib/storage/file-validation";
import {
  listAuditLogsQuerySchema,
  updateSettingsSchema,
} from "@/validators/admin";
import { filePurposeSchema } from "@/validators/files";

describe("Module 19 & 20 validators & security helpers", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalFileSecret = process.env.FILE_SIGNING_SECRET;

  afterEach(() => {
    (process.env as Record<string, string | undefined>).NODE_ENV =
      originalNodeEnv;
    if (originalFileSecret === undefined) {
      delete process.env.FILE_SIGNING_SECRET;
    } else {
      process.env.FILE_SIGNING_SECRET = originalFileSecret;
    }
  });

  it("validates uploaded file magic bytes and size limits", () => {
    expect(
      validateUploadedFile(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]))
    ).toBe("image/jpeg");
    expect(
      validateUploadedFile(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      )
    ).toBe("image/png");
    expect(
      validateUploadedFile(Buffer.from("RIFF1234WEBP", "ascii"))
    ).toBe("image/webp");
    expect(
      validateUploadedFile(Buffer.from("%PDF-1.4\n", "ascii"))
    ).toBe("application/pdf");

    // Rejects spoofed MIME / HTML / SVG
    expect(() =>
      validateUploadedFile(Buffer.from("<svg><script/></svg>"), "image/png")
    ).toThrow(/not allowed/i);
    expect(() =>
      validateUploadedFile(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        "image/jpeg"
      )
    ).toThrow(/does not match/i);

    // Rejects > 5 MB
    const oversized = Buffer.alloc(MAX_UPLOAD_BYTES + 1);
    oversized[0] = 0x25;
    oversized[1] = 0x50;
    oversized[2] = 0x44;
    oversized[3] = 0x46;
    oversized[4] = 0x2d;
    expect(() => validateUploadedFile(oversized)).toThrow(/5 MB/i);

    expect(filePurposeSchema.parse("expense_receipt")).toBe("expense_receipt");
    expect(() => filePurposeSchema.parse("other")).toThrow();
  });

  it("signs/verifies file download tokens and requires FILE_SIGNING_SECRET in production", () => {
    process.env.FILE_SIGNING_SECRET = "unit-test-file-signing-secret-32chars";
    const futureExp = Math.floor(Date.now() / 1000) + 600;
    const sig = signFileDownloadToken("42", futureExp);

    expect(verifyFileDownloadToken("42", futureExp, sig)).toBe(true);
    expect(verifyFileDownloadToken("43", futureExp, sig)).toBe(false);
    expect(verifyFileDownloadToken("42", futureExp - 1000, sig)).toBe(false);
    expect(verifyFileDownloadToken("42", futureExp, `${sig}x`)).toBe(false);

    delete process.env.FILE_SIGNING_SECRET;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    expect(() => getFileSigningSecret()).toThrow(/FILE_SIGNING_SECRET/);
  });

  it("validates updateSettingsSchema and listAuditLogsQuerySchema", () => {
    expect(
      updateSettingsSchema.parse({
        gym_name: "Addis Gym",
        currency: "ETB",
        timezone: "Africa/Addis_Ababa",
        grace_days: 3,
      }).gym_name
    ).toBe("Addis Gym");

    expect(() => updateSettingsSchema.parse({})).toThrow();
    expect(() => updateSettingsSchema.parse({ currency: "USD" })).toThrow();
    expect(() =>
      updateSettingsSchema.parse({ timezone: "UTC" })
    ).toThrow();

    const auditQ = listAuditLogsQuerySchema.parse({
      page: "2",
      page_size: "10",
      entity_type: "expense",
      actor_id: "5",
      from: "2026-12-01",
      to: "2026-12-04",
    });
    expect(auditQ.page).toBe(2);
    expect(auditQ.limit).toBe(10);
    expect(auditQ.entityType).toBe("expense");
    expect(() =>
      listAuditLogsQuerySchema.parse({ from: "2026-12-05", to: "2026-12-01" })
    ).toThrow();
  });
});
