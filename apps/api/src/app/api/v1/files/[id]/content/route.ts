import { NextRequest, NextResponse } from "next/server";
import { withErrorHandling } from "@/lib/http/response";
import { parseBigIntId } from "@/validators/users-staff";
import { readSignedFileContent } from "@/services/files.service";

export const GET = withErrorHandling(
  async (
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
  ) => {
    const { id } = await context.params;
    const fileId = parseBigIntId(id, "file ID");
    const expires = request.nextUrl.searchParams.get("expires");
    const sig = request.nextUrl.searchParams.get("sig");

    const { data, mimeType } = await readSignedFileContent(
      fileId,
      expires,
      sig
    );

    const disposition = mimeType === "application/pdf" ? "attachment" : "inline";
    return new NextResponse(new Uint8Array(data), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": disposition,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
);
