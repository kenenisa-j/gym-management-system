import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FileUpload } from "@/components/ui/FileUpload";
import {
  formatFileSize,
  MAX_UPLOAD_SIZE_BYTES,
  uploadFileViaProxy,
  validateUploadFile,
} from "@/lib/files/validation";
import { en } from "@/messages/en";

describe("file upload validation and proxy helper", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("accepts JPEG, PNG, WebP, and PDF up to 5 MB and rejects invalid types/sizes", () => {
    expect(
      validateUploadFile({
        name: "receipt.jpg",
        type: "image/jpeg",
        size: 1024,
      }),
    ).toEqual({ valid: true, mimeType: "image/jpeg" });

    expect(
      validateUploadFile({
        name: "proof.png",
        type: "image/png",
        size: MAX_UPLOAD_SIZE_BYTES,
      }),
    ).toEqual({ valid: true, mimeType: "image/png" });

    expect(
      validateUploadFile({
        name: "avatar.webp",
        type: "image/webp",
        size: 2048,
      }),
    ).toEqual({ valid: true, mimeType: "image/webp" });

    expect(
      validateUploadFile({
        name: "statement.pdf",
        type: "application/pdf",
        size: 4096,
      }),
    ).toEqual({ valid: true, mimeType: "application/pdf" });

    expect(
      validateUploadFile({
        name: "too-big.jpg",
        type: "image/jpeg",
        size: MAX_UPLOAD_SIZE_BYTES + 1,
      }),
    ).toEqual({ valid: false, error: en.ui.fileUpload.fileTooLargeError });

    expect(
      validateUploadFile({
        name: "script.svg",
        type: "image/svg+xml",
        size: 512,
      }),
    ).toEqual({ valid: false, error: en.ui.fileUpload.invalidTypeError });
  });

  it("formats file sizes cleanly", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(15360)).toBe("15 KB");
    expect(formatFileSize(2 * 1024 * 1024)).toBe("2.0 MB");
  });

  it("posts multipart FormData to /api/proxy/files with purpose", async () => {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            id: "14",
            purpose: "payment_proof",
            mime_type: "image/png",
            size_bytes: 42,
            created_at: "2026-12-19T07:00:00.000Z",
          },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchSpy);

    const file = new File(["test"], "proof.png", { type: "image/png" });
    const uploaded = await uploadFileViaProxy(file, "payment_proof");

    expect(uploaded.id).toBe("14");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("/api/proxy/files");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBeInstanceOf(FormData);
    const sentForm = init?.body as FormData;
    expect(sentForm.get("purpose")).toBe("payment_proof");
    expect(sentForm.get("file")).toBeInstanceOf(File);
  });

  it("renders FileUpload dropzone, JPEG/PNG/WebP/PDF accept types, and mobile camera capture", () => {
    const html = renderToStaticMarkup(
      <FileUpload purpose="payment_proof" label="Upload receipt" />,
    );

    expect(html).toContain("Upload receipt");
    expect(html).toContain(en.ui.fileUpload.dropzoneTitle);
    expect(html).toContain(en.ui.fileUpload.chooseFile);
    expect(html).toContain(en.ui.fileUpload.takePhoto);
    expect(html).toContain('accept="image/jpeg,image/png,image/webp,application/pdf"');
    expect(html).toContain('capture="environment"');

    const avatarHtml = renderToStaticMarkup(<FileUpload purpose="avatar" />);
    expect(avatarHtml).toContain('capture="user"');
  });
});
