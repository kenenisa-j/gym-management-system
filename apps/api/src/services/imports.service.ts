import ExcelJS from "exceljs";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import {
  AppError,
  ConflictError,
  NotFoundError,
} from "@/lib/errors/app-error";
import { ClientMetadata } from "@/lib/http/request";
import { recordAuditLog } from "@/lib/audit/audit-log";
import {
  addDaysToDate,
  getGymTodayDate,
  parseDateOnly,
} from "@/lib/utils/date";
import { fromCents, toCents } from "@/lib/utils/money";
import {
  detectImportFileType,
  IMPORT_COLUMNS,
  normalizeEthiopianPhone,
  parseCsvBuffer,
  ParsedImportRow,
  parseXlsxBuffer,
} from "@/validators/imports";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

type ValidatedRowData = {
  fullName: string;
  phone: string;
  email: string | null;
  gender: "male" | "female" | "other" | null;
  dateOfBirth: Date | null;
  address: string | null;
  preferredLanguage: "en" | "am" | "om";
  planId: bigint | null;
  planName: string | null;
  durationDays: number | null;
  priceCharged: string | null;
  startDate: Date | null;
  prepaidAmount: string;
};

function formatBatch(b: {
  id: bigint;
  file_name: string;
  status: string;
  total_rows: number;
  created_rows: number;
  error_rows: number;
  created_at: Date;
  committed_at: Date | null;
  undone_at: Date | null;
}) {
  return {
    id: b.id.toString(),
    file_name: b.file_name,
    status: b.status,
    total_rows: b.total_rows,
    created_rows: b.created_rows,
    error_rows: b.error_rows,
    created_at: b.created_at,
    committed_at: b.committed_at,
    undone_at: b.undone_at,
  };
}

function formatBatchRow(r: {
  row_number: number;
  status: string;
  error_message: string | null;
  raw: unknown;
  member_id: bigint | null;
}) {
  return {
    row_number: r.row_number,
    status: r.status,
    error_message: r.error_message,
    raw: r.raw,
    member_id: r.member_id?.toString() ?? null,
  };
}

export async function generateImportTemplate(): Promise<Buffer> {
  const activePlans = await prisma.membership_plans.findMany({
    where: { is_active: true },
    orderBy: { name: "asc" },
    select: { name: true, duration_days: true, price: true },
  });

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Gym Management System";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Members");
  const headerRow = sheet.addRow([...IMPORT_COLUMNS]);
  headerRow.font = { bold: true };
  sheet.addRow([
    "Abebe Kebede",
    "0911234567",
    "abebe@example.com",
    "male",
    "1995-05-20",
    "Bole, Addis Ababa",
    "en",
    activePlans[0]?.name ?? "Monthly",
    "2026-12-01",
    "0.00",
  ]);

  const plansSheet = workbook.addWorksheet("Membership Plans");
  const plansHeader = plansSheet.addRow([
    "plan_name",
    "duration_days",
    "price_etb",
  ]);
  plansHeader.font = { bold: true };
  for (const p of activePlans) {
    plansSheet.addRow([p.name, p.duration_days, fromCents(toCents(p.price))]);
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

function validateSingleRow(
  raw: Record<string, string | null>,
  planMap: Map<string, { id: bigint; name: string; duration_days: number; price: Prisma.Decimal }>,
  gymToday: Date
): { ok: true; data: ValidatedRowData } | { ok: false; error: string } {
  const fullName = raw.full_name?.trim() ?? "";
  if (fullName.length < 2) {
    return { ok: false, error: "full_name is required (min 2 characters)" };
  }

  const normalizedPhone = raw.phone
    ? normalizeEthiopianPhone(raw.phone)
    : null;
  if (!normalizedPhone) {
    return {
      ok: false,
      error: "Valid Ethiopian phone (09XXXXXXXX, 9XXXXXXXX, or +251...) is required",
    };
  }

  let email: string | null = null;
  if (raw.email) {
    const trimmedEmail = raw.email.trim().toLowerCase();
    if (!EMAIL_RE.test(trimmedEmail)) {
      return { ok: false, error: "Invalid email address" };
    }
    email = trimmedEmail;
  }

  let gender: "male" | "female" | "other" | null = null;
  if (raw.gender) {
    const g = raw.gender.trim().toLowerCase();
    if (g !== "male" && g !== "female" && g !== "other") {
      return { ok: false, error: "gender must be male, female, or other" };
    }
    gender = g;
  }

  let dateOfBirth: Date | null = null;
  if (raw.date_of_birth) {
    if (!DATE_RE.test(raw.date_of_birth)) {
      return { ok: false, error: "date_of_birth must be YYYY-MM-DD" };
    }
    const parsedDob = parseDateOnly(raw.date_of_birth);
    if (Number.isNaN(parsedDob.getTime()) || parsedDob >= gymToday) {
      return { ok: false, error: "date_of_birth must be in the past" };
    }
    dateOfBirth = parsedDob;
  }

  let preferredLanguage: "en" | "am" | "om" = "en";
  if (raw.preferred_language) {
    const lang = raw.preferred_language.trim().toLowerCase();
    if (lang !== "en" && lang !== "am" && lang !== "om") {
      return {
        ok: false,
        error: "preferred_language must be en, am, or om",
      };
    }
    preferredLanguage = lang;
  }

  let planId: bigint | null = null;
  let planName: string | null = null;
  let durationDays: number | null = null;
  let priceCharged: string | null = null;
  let startDate: Date | null = null;
  let prepaidAmount = "0.00";

  if (raw.plan_name) {
    const plan = planMap.get(raw.plan_name.trim().toLowerCase());
    if (!plan) {
      return {
        ok: false,
        error: `Active membership plan '${raw.plan_name}' not found`,
      };
    }
    planId = plan.id;
    planName = plan.name;
    durationDays = plan.duration_days;
    const priceCents = toCents(plan.price);
    priceCharged = fromCents(priceCents);

    if (raw.start_date) {
      if (!DATE_RE.test(raw.start_date)) {
        return { ok: false, error: "start_date must be YYYY-MM-DD" };
      }
      startDate = parseDateOnly(raw.start_date);
    } else {
      startDate = gymToday;
    }

    if (raw.prepaid_amount) {
      let prepaidCents: bigint;
      try {
        prepaidCents = toCents(raw.prepaid_amount);
      } catch {
        return { ok: false, error: "prepaid_amount must be a valid ETB amount" };
      }
      if (prepaidCents < BigInt(0) || prepaidCents > priceCents) {
        return {
          ok: false,
          error: "prepaid_amount must be between 0 and plan price",
        };
      }
      prepaidAmount = fromCents(prepaidCents);
    }
  } else if (raw.prepaid_amount && toCents(raw.prepaid_amount) > BigInt(0)) {
    return {
      ok: false,
      error: "plan_name is required when prepaid_amount is greater than 0",
    };
  }

  return {
    ok: true,
    data: {
      fullName,
      phone: normalizedPhone,
      email,
      gender,
      dateOfBirth,
      address: raw.address?.trim() ?? null,
      preferredLanguage,
      planId,
      planName,
      durationDays,
      priceCharged,
      startDate,
      prepaidAmount,
    },
  };
}

export async function previewImport(
  params: { fileName: string; buffer: Buffer },
  actor: AuthContext
) {
  const fileType = detectImportFileType(params.fileName, params.buffer);
  const parsedRows: ParsedImportRow[] =
    fileType === "csv"
      ? parseCsvBuffer(params.buffer)
      : await parseXlsxBuffer(params.buffer);

  const activePlans = await prisma.membership_plans.findMany({
    where: { is_active: true },
    select: { id: true, name: true, duration_days: true, price: true },
  });
  const planMap = new Map(
    activePlans.map((p) => [p.name.trim().toLowerCase(), p])
  );

  const candidatePhones = new Set<string>();
  const candidateEmails = new Set<string>();
  for (const r of parsedRows) {
    const p = r.raw.phone ? normalizeEthiopianPhone(r.raw.phone) : null;
    if (p) candidatePhones.add(p);
    if (r.raw.email && EMAIL_RE.test(r.raw.email.trim())) {
      candidateEmails.add(r.raw.email.trim().toLowerCase());
    }
  }

  const [existingPhones, existingEmails] = await Promise.all([
    candidatePhones.size > 0
      ? prisma.users.findMany({
          where: { phone: { in: [...candidatePhones] } },
          select: { phone: true },
        })
      : Promise.resolve([]),
    candidateEmails.size > 0
      ? prisma.users.findMany({
          where: {
            OR: [...candidateEmails].map((e) => ({
              email: { equals: e, mode: "insensitive" as const },
            })),
          },
          select: { email: true },
        })
      : Promise.resolve([]),
  ]);

  const dbPhoneSet = new Set(existingPhones.map((u) => u.phone));
  const dbEmailSet = new Set(
    existingEmails
      .map((u) => u.email?.toLowerCase())
      .filter((e): e is string => Boolean(e))
  );

  const seenPhones = new Set<string>();
  const seenEmails = new Set<string>();
  const gymToday = getGymTodayDate();

  const evaluatedRows = parsedRows.map((r) => {
    const validated = validateSingleRow(r.raw, planMap, gymToday);
    if (!validated.ok) {
      return {
        row_number: r.rowNumber,
        raw: r.raw,
        status: "error" as const,
        error_message: validated.error,
      };
    }

    const { phone, email } = validated.data;
    if (seenPhones.has(phone)) {
      return {
        row_number: r.rowNumber,
        raw: r.raw,
        status: "error" as const,
        error_message: `Duplicate phone number in file: ${phone}`,
      };
    }
    seenPhones.add(phone);

    if (dbPhoneSet.has(phone)) {
      return {
        row_number: r.rowNumber,
        raw: r.raw,
        status: "error" as const,
        error_message: `Phone number already exists in system: ${phone}`,
      };
    }

    if (email) {
      if (seenEmails.has(email)) {
        return {
          row_number: r.rowNumber,
          raw: r.raw,
          status: "error" as const,
          error_message: `Duplicate email in file: ${email}`,
        };
      }
      seenEmails.add(email);

      if (dbEmailSet.has(email)) {
        return {
          row_number: r.rowNumber,
          raw: r.raw,
          status: "error" as const,
          error_message: `Email already exists in system: ${email}`,
        };
      }
    }

    return {
      row_number: r.rowNumber,
      raw: { ...r.raw, phone },
      status: "ok" as const,
      error_message: null,
    };
  });

  const errorRows = evaluatedRows.filter((r) => r.status === "error").length;
  const okRows = evaluatedRows.length - errorRows;

  const created = await prisma.$transaction(async (tx) => {
    const batch = await tx.import_batches.create({
      data: {
        file_name: params.fileName.slice(0, 255),
        status: "previewed",
        total_rows: evaluatedRows.length,
        created_rows: 0,
        error_rows: errorRows,
        created_by: actor.userId,
      },
    });

    await tx.import_batch_rows.createMany({
      data: evaluatedRows.map((r) => ({
        batch_id: batch.id,
        row_number: r.row_number,
        raw: r.raw as Prisma.InputJsonValue,
        status: r.status,
        error_message: r.error_message,
      })),
    });

    const rows = await tx.import_batch_rows.findMany({
      where: { batch_id: batch.id },
      orderBy: { row_number: "asc" },
    });

    return { batch, rows };
  });

  return {
    batch: formatBatch(created.batch),
    rows: created.rows.map(formatBatchRow),
    can_commit: errorRows === 0 && okRows > 0,
  };
}

export async function listImports(query: { page: number; limit: number }) {
  const skip = (query.page - 1) * query.limit;
  const [total, rows] = await Promise.all([
    prisma.import_batches.count(),
    prisma.import_batches.findMany({
      orderBy: [{ created_at: "desc" }, { id: "desc" }],
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: rows.map(formatBatch),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function getImportDetail(
  batchId: bigint,
  query: { page: number; limit: number }
) {
  const batch = await prisma.import_batches.findUnique({
    where: { id: batchId },
  });
  if (!batch) {
    throw new NotFoundError("Import batch not found");
  }

  const skip = (query.page - 1) * query.limit;
  const [total, rows] = await Promise.all([
    prisma.import_batch_rows.count({ where: { batch_id: batchId } }),
    prisma.import_batch_rows.findMany({
      where: { batch_id: batchId },
      orderBy: { row_number: "asc" },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    batch: formatBatch(batch),
    rows: {
      items: rows.map(formatBatchRow),
      total,
      page: query.page,
      limit: query.limit,
    },
  };
}

export async function commitImport(
  batchId: bigint,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const committed = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{ id: bigint; status: string; error_rows: number }>
    >`
      SELECT id, status::text AS status, error_rows
      FROM import_batches
      WHERE id = ${batchId}
      FOR UPDATE
    `;

    const batchRow = locked[0];
    if (!batchRow) {
      throw new NotFoundError("Import batch not found");
    }

    if (batchRow.status !== "previewed") {
      throw new ConflictError(
        `Import batch cannot be committed in status '${batchRow.status}'`
      );
    }

    if (batchRow.error_rows > 0) {
      throw new AppError(
        "Import batch contains validation errors and cannot be committed",
        409,
        "IMPORT_HAS_ERRORS"
      );
    }

    const batchRows = await tx.import_batch_rows.findMany({
      where: { batch_id: batchId, status: "ok" },
      orderBy: { row_number: "asc" },
    });

    if (batchRows.length === 0) {
      throw new AppError(
        "Import batch has no valid rows to commit",
        409,
        "IMPORT_HAS_ERRORS"
      );
    }

    const memberRole = await tx.roles.findUniqueOrThrow({
      where: { code: "member" },
      select: { id: true },
    });
    const activePlans = await tx.membership_plans.findMany({
      where: { is_active: true },
      select: { id: true, name: true, duration_days: true, price: true },
    });
    const planMap = new Map(
      activePlans.map((p) => [p.name.trim().toLowerCase(), p])
    );
    const gymToday = getGymTodayDate();

    let createdCount = 0;

    for (const row of batchRows) {
      const raw = (row.raw ?? {}) as Record<string, string | null>;
      const validated = validateSingleRow(raw, planMap, gymToday);
      if (!validated.ok) {
        throw new AppError(
          `Row ${row.row_number}: ${validated.error}`,
          409,
          "IMPORT_HAS_ERRORS"
        );
      }

      const d = validated.data;
      const existingConflict = await tx.users.findFirst({
        where: {
          OR: [
            { phone: d.phone },
            ...(d.email
              ? [{ email: { equals: d.email, mode: "insensitive" as const } }]
              : []),
          ],
        },
        select: { id: true },
      });
      if (existingConflict) {
        throw new ConflictError(
          `Row ${row.row_number} conflicts with an existing user phone or email`
        );
      }

      const user = await tx.users.create({
        data: {
          role_id: memberRole.id,
          full_name: d.fullName,
          phone: d.phone,
          email: d.email,
          preferred_language: d.preferredLanguage,
          password_hash: null,
          status: "active",
          activated_at: null,
        },
        select: { id: true },
      });

      const member = await tx.members.create({
        data: {
          user_id: user.id,
          gender: d.gender,
          date_of_birth: d.dateOfBirth,
          address: d.address,
          import_batch_id: batchId,
          created_by: actor.userId,
        },
        select: { id: true },
      });

      if (d.planId && d.planName && d.durationDays && d.priceCharged && d.startDate) {
        const endDate = addDaysToDate(d.startDate, d.durationDays - 1);
        const ms = await tx.memberships.create({
          data: {
            member_id: member.id,
            plan_id: d.planId,
            plan_name: d.planName,
            duration_days: d.durationDays,
            price_charged: d.priceCharged,
            prepaid_amount: d.prepaidAmount,
            import_batch_id: batchId,
            start_date: d.startDate,
            end_date: endDate,
            created_by: actor.userId,
          },
          select: { id: true },
        });

        await tx.membership_events.create({
          data: {
            membership_id: ms.id,
            event_type: "assigned",
            details: {
              source: "import",
              import_batch_id: batchId.toString(),
              prepaid_amount: d.prepaidAmount,
            },
            actor_id: actor.userId,
          },
        });
      }

      await tx.import_batch_rows.update({
        where: { id: row.id },
        data: { member_id: member.id },
      });
      createdCount++;
    }

    const updatedBatch = await tx.import_batches.update({
      where: { id: batchId },
      data: {
        status: "committed",
        created_rows: createdCount,
        committed_at: new Date(),
      },
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "import.committed",
      entityType: "import_batch",
      entityId: batchId.toString(),
      afterData: { created_rows: createdCount },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updatedBatch;
  });

  return formatBatch(committed);
}

export async function undoImport(batchId: bigint, actor: AuthContext) {
  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: bigint; status: string }>>`
      SELECT id, status::text AS status
      FROM import_batches
      WHERE id = ${batchId}
      FOR UPDATE
    `;

    const batchRow = locked[0];
    if (!batchRow) {
      throw new NotFoundError("Import batch not found");
    }

    if (batchRow.status !== "committed") {
      throw new AppError(
        `Only a committed import can be undone (current status: ${batchRow.status})`,
        409,
        "IMPORT_NOT_COMMITTED"
      );
    }

    // Reuses PostgreSQL undo_import_batch() which preserves members with activity
    // and writes the 'import.undo' audit_logs entry atomically.
    const undoRows = await tx.$queryRaw<
      Array<{ removed: number; kept: number }>
    >`
      SELECT removed, kept
      FROM undo_import_batch(${batchId}, ${actor.userId})
    `;

    const updatedBatch = await tx.import_batches.findUniqueOrThrow({
      where: { id: batchId },
      select: { status: true },
    });

    return {
      removed: undoRows[0]?.removed ?? 0,
      kept: undoRows[0]?.kept ?? 0,
      status: updatedBatch.status,
    };
  });

  return result;
}
