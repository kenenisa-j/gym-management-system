import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { signAccessToken } from "@/lib/security/tokens";
import { POST as uploadFileRoute } from "@/app/api/v1/files/route";
import { GET as getFileUrlRoute } from "@/app/api/v1/files/[id]/route";
import { GET as getFileContentRoute } from "@/app/api/v1/files/[id]/content/route";
import { POST as createExpenseRoute } from "@/app/api/v1/expenses/route";

const suffix = Math.floor(100000 + Math.random() * 899999);
const ownerPhone = `+251981${suffix}`;
const memberAPhone = `+251982${suffix}`;
const memberBPhone = `+251983${suffix}`;

let ownerUserId: bigint;
let memberAUserId: bigint;
let memberBUserId: bigint;

let ownerToken: string;
let memberAToken: string;
let memberBToken: string;

let tempStorageDir: string;
const originalStorageDir = process.env.FILE_STORAGE_DIR;
const originalFileSecret = process.env.FILE_SIGNING_SECRET;

const createdFileIds: bigint[] = [];
const createdExpenseIds: bigint[] = [];

function makeUploadRequest(
  bytes: Buffer,
  filename: string,
  mimeType: string,
  purpose: string,
  token?: string
) {
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(bytes)], { type: mimeType }), filename);
  form.set("purpose", purpose);

  const headers = new Headers();
  if (token) {
    headers.set("authorization", `Bearer ${token}`);
  }
  return new NextRequest("http://localhost/api/v1/files", {
    method: "POST",
    headers,
    body: form,
  });
}

beforeAll(async () => {
  tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "gms-files-test-"));
  process.env.FILE_STORAGE_DIR = tempStorageDir;
  process.env.FILE_SIGNING_SECRET = "integration-file-signing-secret-32ch";

  const ownerRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "owner" },
  });
  const memberRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "member" },
  });

  const ownerUser = await prisma.users.create({
    data: {
      role_id: ownerRole.id,
      full_name: "M19 Owner",
      phone: ownerPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-hash",
    },
  });
  ownerUserId = ownerUser.id;
  ownerToken = signAccessToken(ownerUser.id.toString(), "owner").token;

  const memberA = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "M19 Member A",
      phone: memberAPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-hash",
    },
  });
  memberAUserId = memberA.id;
  memberAToken = signAccessToken(memberA.id.toString(), "member").token;

  const memberB = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "M19 Member B",
      phone: memberBPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-hash",
    },
  });
  memberBUserId = memberB.id;
  memberBToken = signAccessToken(memberB.id.toString(), "member").token;

  const future = new Date(Date.now() + 86_400_000);
  const [ownerSession, memberASession, memberBSession] = await Promise.all([
    prisma.refresh_tokens.create({
      data: { user_id: ownerUserId, token_hash: crypto.randomUUID(), expires_at: future },
      select: { id: true },
    }),
    prisma.refresh_tokens.create({
      data: { user_id: memberAUserId, token_hash: crypto.randomUUID(), expires_at: future },
      select: { id: true },
    }),
    prisma.refresh_tokens.create({
      data: { user_id: memberBUserId, token_hash: crypto.randomUUID(), expires_at: future },
      select: { id: true },
    }),
  ]);
  ownerToken = signAccessToken(ownerUserId.toString(), "owner", {
    sessionId: ownerSession.id.toString(),
  }).token;
  memberAToken = signAccessToken(memberAUserId.toString(), "member", {
    sessionId: memberASession.id.toString(),
  }).token;
  memberBToken = signAccessToken(memberBUserId.toString(), "member", {
    sessionId: memberBSession.id.toString(),
  }).token;
});

afterAll(async () => {
  if (originalStorageDir === undefined) {
    delete process.env.FILE_STORAGE_DIR;
  } else {
    process.env.FILE_STORAGE_DIR = originalStorageDir;
  }
  if (originalFileSecret === undefined) {
    delete process.env.FILE_SIGNING_SECRET;
  } else {
    process.env.FILE_SIGNING_SECRET = originalFileSecret;
  }

  if (createdExpenseIds.length > 0) {
    await prisma.expenses.deleteMany({
      where: { id: { in: createdExpenseIds } },
    });
  }
  if (createdFileIds.length > 0) {
    await prisma.files.deleteMany({
      where: { id: { in: createdFileIds } },
    });
  }
  await prisma.refresh_tokens.deleteMany({
    where: { user_id: { in: [ownerUserId, memberAUserId, memberBUserId] } },
  });
  for (const uid of [memberBUserId, memberAUserId, ownerUserId]) {
    try {
      await prisma.users.deleteMany({ where: { id: uid } });
    } catch {
      // Ignore FK constraint from append-only audit_logs
    }
  }
  if (tempStorageDir) {
    await fs.rm(tempStorageDir, { recursive: true, force: true });
  }
});

describe("Module 19: Private Files & Signed URLs integration tests", () => {
  it("validates upload auth, magic bytes, and size limits", async () => {
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);

    const unauth = await uploadFileRoute(
      makeUploadRequest(pngBytes, "proof.png", "image/png", "payment_proof")
    );
    expect(unauth.status).toBe(401);

    const badMime = await uploadFileRoute(
      makeUploadRequest(
        Buffer.from("<html><script>alert(1)</script></html>"),
        "evil.png",
        "image/png",
        "payment_proof",
        memberAToken
      )
    );
    expect(badMime.status).toBe(400);
    expect((await badMime.json()).error.code).toBe("FILE_TYPE_NOT_ALLOWED");

    const tooLarge = Buffer.alloc(5 * 1024 * 1024 + 1);
    tooLarge[0] = 0x25;
    tooLarge[1] = 0x50;
    tooLarge[2] = 0x44;
    tooLarge[3] = 0x46;
    tooLarge[4] = 0x2d;
    const largeRes = await uploadFileRoute(
      makeUploadRequest(
        tooLarge,
        "huge.pdf",
        "application/pdf",
        "payment_proof",
        memberAToken
      )
    );
    expect(largeRes.status).toBe(400);
    expect((await largeRes.json()).error.code).toBe("FILE_TOO_LARGE");
  });

  it("uploads private files, enforces access control, serves signed downloads, and links expense receipts", async () => {
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);

    const upRes = await uploadFileRoute(
      makeUploadRequest(
        pngBytes,
        "receipt.png",
        "image/png",
        "payment_proof",
        memberAToken
      )
    );
    expect(upRes.status).toBe(201);
    const upBody = await upRes.json();
    const fileId = upBody.data.id as string;
    createdFileIds.push(BigInt(fileId));
    expect(upBody.data.mime_type).toBe("image/png");
    expect(upBody.data.size_bytes).toBe(pngBytes.length);

    // Other member cannot get signed URL for Member A's payment_proof
    const otherForbidden = await getFileUrlRoute(
      new NextRequest(`http://localhost/api/v1/files/${fileId}`, {
        headers: { authorization: `Bearer ${memberBToken}` },
      }),
      { params: Promise.resolve({ id: fileId }) }
    );
    expect(otherForbidden.status).toBe(403);

    // Uploader & staff (owner) can get signed URL
    const ownerUrlRes = await getFileUrlRoute(
      new NextRequest(`http://localhost/api/v1/files/${fileId}`, {
        headers: { authorization: `Bearer ${ownerToken}` },
      }),
      { params: Promise.resolve({ id: fileId }) }
    );
    expect(ownerUrlRes.status).toBe(200);
    const urlBody = await ownerUrlRes.json();
    const signedUrl = new URL(urlBody.data.url as string);

    // Download with valid signature
    const contentRes = await getFileContentRoute(
      new NextRequest(signedUrl.toString()),
      { params: Promise.resolve({ id: fileId }) }
    );
    expect(contentRes.status).toBe(200);
    expect(contentRes.headers.get("content-type")).toBe("image/png");
    expect(contentRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await contentRes.arrayBuffer())).toEqual(pngBytes);

    // Tampered signature rejected
    const badContentRes = await getFileContentRoute(
      new NextRequest(
        `${signedUrl.origin}${signedUrl.pathname}?expires=${signedUrl.searchParams.get("expires")}&sig=tampered`
      ),
      { params: Promise.resolve({ id: fileId }) }
    );
    expect(badContentRes.status).toBe(401);

    // Upload PDF expense_receipt and link to expense
    const pdfBytes = Buffer.from("%PDF-1.4\n%test\n", "ascii");
    const expFileRes = await uploadFileRoute(
      makeUploadRequest(
        pdfBytes,
        "invoice.pdf",
        "application/pdf",
        "expense_receipt",
        ownerToken
      )
    );
    expect(expFileRes.status).toBe(201);
    const expFileId = (await expFileRes.json()).data.id as string;
    createdFileIds.push(BigInt(expFileId));

    const expRes = await createExpenseRoute(
      new NextRequest("http://localhost/api/v1/expenses", {
        method: "POST",
        headers: {
          authorization: `Bearer ${ownerToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          category: "other",
          amount: "45.00",
          description: `M19 Receipt Test ${suffix}`,
          receipt_file_id: Number(expFileId),
        }),
      })
    );
    expect(expRes.status).toBe(201);
    const expBody = await expRes.json();
    createdExpenseIds.push(BigInt(expBody.data.id));
    expect(expBody.data.receipt_file_id).toBe(expFileId);
  });
});
