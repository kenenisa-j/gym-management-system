import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import crypto from "node:crypto";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { signAccessToken } from "@/lib/security/tokens";
import { GET as templateRoute } from "@/app/api/v1/imports/template/route";
import {
  GET as listImportsRoute,
  POST as previewImportRoute,
} from "@/app/api/v1/imports/route";
import { GET as getImportRoute } from "@/app/api/v1/imports/[id]/route";
import { POST as commitImportRoute } from "@/app/api/v1/imports/[id]/commit/route";
import { POST as undoImportRoute } from "@/app/api/v1/imports/[id]/undo/route";

const suffix = Math.floor(100000 + Math.random() * 899999);
const ownerPhone = `+251941${suffix}`;
const recPhone = `+251942${suffix}`;
const existingMemberPhone = `+251943${suffix}`;
const existingMemberEmail = `m21-existing-${suffix}@test.local`;

let ownerUserId: bigint;
let recUserId: bigint;
let existingUserId: bigint;
let planId: bigint;
let planName: string;

let ownerToken: string;
let recToken: string;

const createdBatchIds: bigint[] = [];

function makeUploadReq(
  fileName: string,
  buffer: Buffer,
  mimeType: string,
  token?: string
) {
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(buffer)], { type: mimeType }), fileName);
  const headers = new Headers();
  if (token) {
    headers.set("authorization", `Bearer ${token}`);
  }
  return new NextRequest("http://localhost/api/v1/imports", {
    method: "POST",
    headers,
    body: form,
  });
}

beforeAll(async () => {
  const ownerRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "owner" },
  });
  const recRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "receptionist" },
  });
  const memberRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "member" },
  });

  const ownerUser = await prisma.users.create({
    data: {
      role_id: ownerRole.id,
      full_name: "M21 Owner",
      phone: ownerPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-hash",
    },
  });
  ownerUserId = ownerUser.id;
  ownerToken = signAccessToken(ownerUser.id.toString(), "owner").token;

  const recUser = await prisma.users.create({
    data: {
      role_id: recRole.id,
      full_name: "M21 Receptionist",
      phone: recPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-hash",
    },
  });
  recUserId = recUser.id;
  recToken = signAccessToken(recUser.id.toString(), "receptionist").token;

  const existingUser = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "M21 Existing",
      phone: existingMemberPhone,
      email: existingMemberEmail,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-hash",
    },
  });
  existingUserId = existingUser.id;

  const future = new Date(Date.now() + 86_400_000);
  const [ownerSession, recSession] = await Promise.all([
    prisma.refresh_tokens.create({
      data: { user_id: ownerUserId, token_hash: crypto.randomUUID(), expires_at: future },
      select: { id: true },
    }),
    prisma.refresh_tokens.create({
      data: { user_id: recUserId, token_hash: crypto.randomUUID(), expires_at: future },
      select: { id: true },
    }),
  ]);
  ownerToken = signAccessToken(ownerUserId.toString(), "owner", {
    sessionId: ownerSession.id.toString(),
  }).token;
  recToken = signAccessToken(recUserId.toString(), "receptionist", {
    sessionId: recSession.id.toString(),
  }).token;

  planName = `M21 Plan ${suffix}`;
  const plan = await prisma.membership_plans.create({
    data: {
      name: planName,
      duration_days: 30,
      price: 1500,
    },
  });
  planId = plan.id;
});

afterAll(async () => {
  // Note: payments and audit_logs are append-only in PostgreSQL.
  // Remove only batches/rows/plans/users that do not violate append-only FKs.
  for (const bId of createdBatchIds) {
    try {
      await prisma.import_batches.deleteMany({ where: { id: bId } });
    } catch {
      // Ignore if partially_undone batch still has members with activity
    }
  }
  try {
    await prisma.membership_plans.deleteMany({ where: { id: planId } });
  } catch {
    // Ignore if referenced by kept memberships
  }
  await prisma.refresh_tokens.deleteMany({
    where: { user_id: { in: [ownerUserId, recUserId] } },
  });
  for (const uid of [existingUserId, recUserId, ownerUserId]) {
    try {
      await prisma.users.deleteMany({ where: { id: uid } });
    } catch {
      // Ignore FK constraint from append-only audit_logs/payments
    }
  }
});

describe("Module 21: Bulk Imports integration tests", () => {
  it("enforces members.import permission and downloads XLSX template", async () => {
    const unauth = await templateRoute(
      new NextRequest("http://localhost/api/v1/imports/template")
    );
    expect(unauth.status).toBe(401);

    const forbidden = await templateRoute(
      new NextRequest("http://localhost/api/v1/imports/template", {
        headers: { authorization: `Bearer ${recToken}` },
      })
    );
    expect(forbidden.status).toBe(403);

    const res = await templateRoute(
      new NextRequest("http://localhost/api/v1/imports/template", {
        headers: { authorization: `Bearer ${ownerToken}` },
      })
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  });

  it("rejects invalid/oversized files and previews duplicates & DB conflicts", async () => {
    const badType = await previewImportRoute(
      makeUploadReq(
        "bad.exe",
        Buffer.from("MZ-binary", "utf8"),
        "application/octet-stream",
        ownerToken
      )
    );
    expect(badType.status).toBe(400);
    expect((await badType.json()).error.code).toBe("FILE_TYPE_NOT_ALLOWED");

    const oversized = await previewImportRoute(
      makeUploadReq(
        "big.csv",
        Buffer.alloc(5 * 1024 * 1024 + 1, 0x61),
        "text/csv",
        ownerToken
      )
    );
    expect(oversized.status).toBe(400);
    expect((await oversized.json()).error.code).toBe("FILE_TOO_LARGE");

    const csvWithErrors = [
      "full_name,phone,email,plan_name,prepaid_amount",
      `Valid Row,0912${suffix.toString().slice(0, 6)},m21-ok-${suffix}@test.local,${planName},500.00`,
      `Dup Phone,0912${suffix.toString().slice(0, 6)},m21-dup-${suffix}@test.local,${planName},0`,
      `Existing DB,${existingMemberPhone},${existingMemberEmail},${planName},0`,
      `Over Prepaid,0913${suffix.toString().slice(0, 6)},,${planName},2000.00`,
    ].join("\n");

    const prevRes = await previewImportRoute(
      makeUploadReq(
        "errors.csv",
        Buffer.from(csvWithErrors, "utf8"),
        "text/csv",
        ownerToken
      )
    );
    expect(prevRes.status).toBe(201);
    const prevBody = await prevRes.json();
    const errBatchId = prevBody.data.batch.id as string;
    createdBatchIds.push(BigInt(errBatchId));

    expect(prevBody.data.can_commit).toBe(false);
    expect(prevBody.data.batch.error_rows).toBe(3);

    // Cannot commit batch with errors
    const commitErr = await commitImportRoute(
      new NextRequest(`http://localhost/api/v1/imports/${errBatchId}/commit`, {
        method: "POST",
        headers: { authorization: `Bearer ${ownerToken}` },
      }),
      { params: Promise.resolve({ id: errBatchId }) }
    );
    expect(commitErr.status).toBe(409);
    expect((await commitErr.json()).error.code).toBe("IMPORT_HAS_ERRORS");
  });

  it("commits a valid XLSX batch atomically, prevents double commit, and undoes untouched members", async () => {
    const p1 = `0914${suffix.toString().slice(0, 6)}`;
    const p2 = `915${suffix.toString().slice(0, 6)}`;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Members");
    ws.addRow([
      "full_name",
      "phone",
      "email",
      "preferred_language",
      "plan_name",
      "start_date",
      "prepaid_amount",
    ]);
    ws.addRow([
      "Import One",
      p1,
      `imp1-${suffix}@test.local`,
      "en",
      planName,
      "2026-12-01",
      "300.00",
    ]);
    ws.addRow([
      "Import Two",
      p2,
      `imp2-${suffix}@test.local`,
      "am",
      planName,
      "2026-12-01",
      "0.00",
    ]);
    const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());

    const prevRes = await previewImportRoute(
      makeUploadReq(
        "valid.xlsx",
        xlsxBuf,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ownerToken
      )
    );
    expect(prevRes.status).toBe(201);
    const prevBody = await prevRes.json();
    const batchId = prevBody.data.batch.id as string;
    createdBatchIds.push(BigInt(batchId));
    expect(prevBody.data.can_commit).toBe(true);

    // List & Detail
    const listRes = await listImportsRoute(
      new NextRequest("http://localhost/api/v1/imports?page=1&page_size=10", {
        headers: { authorization: `Bearer ${ownerToken}` },
      })
    );
    expect(listRes.status).toBe(200);

    const detailRes = await getImportRoute(
      new NextRequest(`http://localhost/api/v1/imports/${batchId}?page=1&page_size=10`, {
        headers: { authorization: `Bearer ${ownerToken}` },
      }),
      { params: Promise.resolve({ id: batchId }) }
    );
    expect(detailRes.status).toBe(200);
    expect((await detailRes.json()).data.rows.items).toHaveLength(2);

    // Undo before commit -> 409 IMPORT_NOT_COMMITTED
    const earlyUndo = await undoImportRoute(
      new NextRequest(`http://localhost/api/v1/imports/${batchId}/undo`, {
        method: "POST",
        headers: { authorization: `Bearer ${ownerToken}` },
      }),
      { params: Promise.resolve({ id: batchId }) }
    );
    expect(earlyUndo.status).toBe(409);

    // Commit
    const commitRes = await commitImportRoute(
      new NextRequest(`http://localhost/api/v1/imports/${batchId}/commit`, {
        method: "POST",
        headers: { authorization: `Bearer ${ownerToken}` },
      }),
      { params: Promise.resolve({ id: batchId }) }
    );
    expect(commitRes.status).toBe(200);
    const commitBody = await commitRes.json();
    expect(commitBody.data.status).toBe("committed");
    expect(commitBody.data.created_rows).toBe(2);

    // Repeated commit -> 409
    const reCommit = await commitImportRoute(
      new NextRequest(`http://localhost/api/v1/imports/${batchId}/commit`, {
        method: "POST",
        headers: { authorization: `Bearer ${ownerToken}` },
      }),
      { params: Promise.resolve({ id: batchId }) }
    );
    expect(reCommit.status).toBe(409);

    // Undo untouched batch
    const undoRes = await undoImportRoute(
      new NextRequest(`http://localhost/api/v1/imports/${batchId}/undo`, {
        method: "POST",
        headers: { authorization: `Bearer ${ownerToken}` },
      }),
      { params: Promise.resolve({ id: batchId }) }
    );
    expect(undoRes.status).toBe(200);
    const undoBody = await undoRes.json();
    expect(undoBody.data.removed).toBe(2);
    expect(undoBody.data.kept).toBe(0);
    expect(undoBody.data.status).toBe("undone");

    // Repeated undo -> 409 IMPORT_NOT_COMMITTED
    const reUndo = await undoImportRoute(
      new NextRequest(`http://localhost/api/v1/imports/${batchId}/undo`, {
        method: "POST",
        headers: { authorization: `Bearer ${ownerToken}` },
      }),
      { params: Promise.resolve({ id: batchId }) }
    );
    expect(reUndo.status).toBe(409);
  });

  it("undo preserves members with post-import activity (partially_undone) and records audit logs", async () => {
    const p1 = `0916${suffix.toString().slice(0, 6)}`;
    const p2 = `0917${suffix.toString().slice(0, 6)}`;
    const csv = [
      "full_name,phone,plan_name,prepaid_amount",
      `Keep Active,${p1},${planName},100.00`,
      `Remove Untouched,${p2},${planName},0.00`,
    ].join("\n");

    const prevRes = await previewImportRoute(
      makeUploadReq("partial.csv", Buffer.from(csv, "utf8"), "text/csv", ownerToken)
    );
    const batchId = (await prevRes.json()).data.batch.id as string;
    createdBatchIds.push(BigInt(batchId));

    const commitRes = await commitImportRoute(
      new NextRequest(`http://localhost/api/v1/imports/${batchId}/commit`, {
        method: "POST",
        headers: { authorization: `Bearer ${ownerToken}` },
      }),
      { params: Promise.resolve({ id: batchId }) }
    );
    expect(commitRes.status).toBe(200);

    // Record a payment for the first imported member -> post-import activity
    const importedMembers = await prisma.members.findMany({
      where: { import_batch_id: BigInt(batchId) },
      orderBy: { id: "asc" },
    });
    expect(importedMembers).toHaveLength(2);
    const keptMember = importedMembers[0]!;

    const counter = await prisma.receipt_counter.update({
      where: { id: 1 },
      data: { last_no: { increment: 1 } },
    });
    await prisma.payments.create({
      data: {
        receipt_no: counter.last_no,
        member_id: keptMember.id,
        payment_type: "other",
        method: "cash",
        status: "verified",
        amount: 50,
        recorded_by: ownerUserId,
        verified_by: ownerUserId,
        verified_at: new Date(),
      },
    });

    const undoRes = await undoImportRoute(
      new NextRequest(`http://localhost/api/v1/imports/${batchId}/undo`, {
        method: "POST",
        headers: { authorization: `Bearer ${ownerToken}` },
      }),
      { params: Promise.resolve({ id: batchId }) }
    );
    expect(undoRes.status).toBe(200);
    const undoBody = await undoRes.json();
    expect(undoBody.data.removed).toBe(1);
    expect(undoBody.data.kept).toBe(1);
    expect(undoBody.data.status).toBe("partially_undone");

    const audits = await prisma.audit_logs.findMany({
      where: { entity_type: "import_batch", entity_id: batchId },
      orderBy: { created_at: "asc" },
    });
    expect(audits.map((a) => a.action)).toEqual([
      "import.committed",
      "import.undo",
    ]);
  });
});
