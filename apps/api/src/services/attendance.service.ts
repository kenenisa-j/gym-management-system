import crypto from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import {
  ConflictError,
  ForbiddenError,
  InternalServerError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors/app-error";
import { ClientMetadata } from "@/lib/http/request";
import { recordAuditLog } from "@/lib/audit/audit-log";
import { getQrTokenSecret } from "@/lib/security/tokens";
import { getGymTodayDate, parseDateOnly } from "@/lib/utils/date";
import { parseBigIntId } from "@/validators/users-staff";
import {
  ListAttendanceQuery,
  ListCheckinAttemptsQuery,
  ManualCheckInInput,
  ManualCheckOutInput,
  QrScanInput,
  ValidateQrInput,
} from "@/validators/attendance";

const ATTENDANCE_INCLUDE = {
  members: {
    select: {
      id: true,
      user_id: true,
      membership_code: true,
      users_members_user_idTousers: {
        select: { full_name: true, phone: true },
      },
    },
  },
  memberships: {
    select: {
      id: true,
      plan_name: true,
      start_date: true,
      end_date: true,
    },
  },
  users: {
    select: { id: true, full_name: true },
  },
} satisfies Prisma.attendanceInclude;

type AttendanceWithRelations = Prisma.attendanceGetPayload<{
  include: typeof ATTENDANCE_INCLUDE;
}>;

function formatAttendance(a: AttendanceWithRelations) {
  const durationSeconds =
    a.checked_out_at !== null
      ? Math.max(
          0,
          Math.round(
            (a.checked_out_at.getTime() - a.checked_in_at.getTime()) / 1000
          )
        )
      : null;

  return {
    id: a.id.toString(),
    memberId: a.member_id.toString(),
    membershipCode: a.members.membership_code,
    memberName: a.members.users_members_user_idTousers.full_name,
    membershipId: a.membership_id?.toString() ?? null,
    planName: a.memberships?.plan_name ?? null,
    localDate: a.local_date,
    checkedInAt: a.checked_in_at,
    checkedOutAt: a.checked_out_at,
    durationSeconds,
    autoClosed: a.auto_closed,
    checkInMethod: a.check_in_method,
    checkOutMethod: a.check_out_method,
    overrideReason: a.override_reason,
    recordedBy: a.users
      ? { id: a.users.id.toString(), fullName: a.users.full_name }
      : null,
  };
}

function hashQrToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function deriveQrToken(id: bigint, createdAt: Date): string {
  return crypto
    .createHmac("sha256", getQrTokenSecret())
    .update(`gym-qr:v1:${id.toString()}:${createdAt.toISOString()}`)
    .digest("base64url");
}

function getQrBaseUrl(): string {
  const raw = process.env.QR_BASE_URL?.trim();
  if (!raw) {
    throw new InternalServerError(
      "QR_BASE_URL environment variable is not configured"
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new InternalServerError("QR_BASE_URL must be a valid URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new InternalServerError("QR_BASE_URL must use http or https");
  }
  return raw.replace(/\/+$/, "");
}

function buildQrUrl(rawToken: string): string {
  return `${getQrBaseUrl()}/checkin?token=${encodeURIComponent(rawToken)}`;
}

function mapCheckinRejection(result: string): never {
  switch (result) {
    case "already_checked_in":
      throw new ConflictError("Member is already checked in today", {
        result,
      });
    case "already_checked_out":
      throw new ConflictError("Member has already checked out today", {
        result,
      });
    case "expired":
      throw new ForbiddenError("Membership is expired");
    case "suspended":
      throw new ForbiddenError("Member is suspended");
    case "frozen":
      throw new ForbiddenError("Membership is currently frozen");
    case "inactive":
      throw new ForbiddenError("Member account is inactive");
    case "not_checked_in":
      throw new ValidationError("Member is not currently checked in today", {
        result,
      });
    default:
      throw new ValidationError(`Check-in rejected: ${result}`, { result });
  }
}

async function assertTrainerCanAccessMember(
  memberId: bigint,
  actor: AuthContext
): Promise<void> {
  if (actor.role !== "trainer") return;

  const trainer = await prisma.trainers.findUnique({
    where: { user_id: actor.userId },
    select: { id: true },
  });
  if (!trainer) {
    throw new ForbiddenError("Trainer profile not found");
  }

  const assigned = await prisma.member_trainer_assignments.findFirst({
    where: {
      member_id: memberId,
      trainer_id: trainer.id,
      OR: [{ end_date: null }, { end_date: { gte: new Date() } }],
    },
    select: { id: true },
  });
  if (!assigned) {
    throw new ForbiddenError(
      "Trainers can only access attendance for their assigned members"
    );
  }
}

export async function rotateGymQrToken(
  actor: AuthContext,
  meta: ClientMetadata
) {
  const pendingHash = `pending:${crypto.randomUUID()}`;

  const result = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ rotate_qr_token: bigint }>>`
      SELECT rotate_qr_token(${pendingHash}, ${actor.userId})
    `;
    const qrTokenId = rows[0]?.rotate_qr_token;
    if (!qrTokenId) {
      throw new InternalServerError("Failed to create QR token");
    }

    const inserted = await tx.qr_tokens.findUniqueOrThrow({
      where: { id: qrTokenId },
      select: { id: true, is_active: true, created_at: true },
    });

    const rawToken = deriveQrToken(inserted.id, inserted.created_at);
    const tokenHash = hashQrToken(rawToken);

    await tx.qr_tokens.update({
      where: { id: inserted.id },
      data: { token_hash: tokenHash },
    });

    return {
      qrTokenId: inserted.id.toString(),
      isActive: inserted.is_active,
      createdAt: inserted.created_at,
      rawToken,
    };
  });

  await recordAuditLog(prisma, {
    actorId: actor.userId,
    action: "attendance.qr_rotated",
    entityType: "qr_token",
    entityId: result.qrTokenId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return {
    qrTokenId: result.qrTokenId,
    rawToken: result.rawToken,
  };
}

export async function qrCheckIn(
  input: QrScanInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const member = await prisma.members.findUnique({
    where: { user_id: actor.userId },
    select: { id: true },
  });
  if (!member) {
    throw new NotFoundError("Member profile not found for this account");
  }

  const tokenHash = hashQrToken(input.qrToken);
  const qr = await prisma.qr_tokens.findFirst({
    where: { token_hash: tokenHash, is_active: true },
    select: { id: true },
  });

  if (!qr) {
    await prisma.$executeRaw`
      INSERT INTO checkin_attempts (member_id, method, result, recorded_by, ip_address, user_agent)
      VALUES (${member.id}, 'qr'::checkin_method, 'invalid_qr'::checkin_result, ${actor.userId}, ${meta.ipAddress}::inet, ${meta.userAgent})
    `;
    throw new ValidationError("Invalid or revoked gym QR code", {
      result: "invalid_qr",
    });
  }

  const rows = await prisma.$queryRaw<
    Array<{ result: string; attendance_id: bigint | null }>
  >`
    SELECT result::text AS result, attendance_id
    FROM checkin_member(
      ${member.id},
      'qr'::checkin_method,
      ${qr.id},
      ${actor.userId},
      ${meta.ipAddress}::inet,
      ${meta.userAgent}
    )
  `;

  const row = rows[0];
  if (!row || row.result !== "success" || !row.attendance_id) {
    mapCheckinRejection(row?.result ?? "invalid_qr");
  }

  const attendance = await prisma.attendance.findUniqueOrThrow({
    where: { id: row.attendance_id },
    include: ATTENDANCE_INCLUDE,
  });

  return formatAttendance(attendance);
}

export async function qrCheckOut(
  input: QrScanInput,
  actor: AuthContext
) {
  const member = await prisma.members.findUnique({
    where: { user_id: actor.userId },
    select: { id: true },
  });
  if (!member) {
    throw new NotFoundError("Member profile not found for this account");
  }

  const tokenHash = hashQrToken(input.qrToken);
  const qr = await prisma.qr_tokens.findFirst({
    where: { token_hash: tokenHash, is_active: true },
    select: { id: true },
  });
  if (!qr) {
    throw new ValidationError("Invalid or revoked gym QR code", {
      result: "invalid_qr",
    });
  }

  const rows = await prisma.$queryRaw<Array<{ checkout_member: string }>>`
    SELECT checkout_member(${member.id}, 'qr'::checkin_method)::text AS checkout_member
  `;

  const result = rows[0]?.checkout_member ?? "not_checked_in";
  if (result !== "success") {
    mapCheckinRejection(result);
  }

  const latest = await prisma.attendance.findFirstOrThrow({
    where: { member_id: member.id },
    orderBy: { local_date: "desc" },
    include: ATTENDANCE_INCLUDE,
  });

  return formatAttendance(latest);
}

export async function manualCheckIn(
  input: ManualCheckInInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const memberId = parseBigIntId(input.memberId, "member ID");
  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: { id: true },
  });
  if (!member) {
    throw new NotFoundError("Member not found");
  }

  if (input.override && !actor.permissions.has("attendance.override")) {
    throw new ForbiddenError(
      "You do not have permission to override a rejected check-in"
    );
  }

  const rows = await prisma.$queryRaw<
    Array<{ result: string; attendance_id: bigint | null }>
  >`
    SELECT result::text AS result, attendance_id
    FROM checkin_member(
      ${memberId},
      'manual'::checkin_method,
      NULL,
      ${actor.userId},
      ${meta.ipAddress}::inet,
      ${meta.userAgent}
    )
  `;

  const row = rows[0];
  if (row && row.result === "success" && row.attendance_id) {
    const attendance = await prisma.attendance.findUniqueOrThrow({
      where: { id: row.attendance_id },
      include: ATTENDANCE_INCLUDE,
    });

    await recordAuditLog(prisma, {
      actorId: actor.userId,
      action: "attendance.manual_checkin",
      entityType: "attendance",
      entityId: attendance.id.toString(),
      afterData: { memberId: memberId.toString() },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return formatAttendance(attendance);
  }

  const rejection = row?.result ?? "expired";
  const overridable = ["expired", "suspended", "frozen", "inactive"];

  if (!input.override || !overridable.includes(rejection)) {
    mapCheckinRejection(rejection);
  }

  const overridden = await prisma.$transaction(async (tx) => {
    // Trigger `attendance_local_date` sets `local_date` from `checked_in_at` in Africa/Addis_Ababa
    const created = await tx.attendance.create({
      data: {
        member_id: memberId,
        local_date: new Date(),
        check_in_method: "manual",
        recorded_by: actor.userId,
        override_reason: input.overrideReason!,
      },
      include: ATTENDANCE_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "attendance.override_checkin",
      entityType: "attendance",
      entityId: created.id.toString(),
      afterData: {
        memberId: memberId.toString(),
        rejectedReason: rejection,
        overrideReason: input.overrideReason,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return created;
  });

  return formatAttendance(overridden);
}

export async function manualCheckOut(
  input: ManualCheckOutInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const memberId = parseBigIntId(input.memberId, "member ID");
  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: { id: true },
  });
  if (!member) {
    throw new NotFoundError("Member not found");
  }

  const rows = await prisma.$queryRaw<Array<{ checkout_member: string }>>`
    SELECT checkout_member(${memberId}, 'manual'::checkin_method)::text AS checkout_member
  `;

  const result = rows[0]?.checkout_member ?? "not_checked_in";
  if (result !== "success") {
    mapCheckinRejection(result);
  }

  const latest = await prisma.attendance.findFirstOrThrow({
    where: { member_id: memberId },
    orderBy: { local_date: "desc" },
    include: ATTENDANCE_INCLUDE,
  });

  await recordAuditLog(prisma, {
    actorId: actor.userId,
    action: "attendance.manual_checkout",
    entityType: "attendance",
    entityId: latest.id.toString(),
    afterData: { memberId: memberId.toString() },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return formatAttendance(latest);
}

export async function autoCloseOpenVisits(
  actor: AuthContext,
  meta: ClientMetadata
) {
  const rows = await prisma.$queryRaw<Array<{ auto_close_open_visits: number }>>`
    SELECT auto_close_open_visits()
  `;
  const closedCount = rows[0]?.auto_close_open_visits ?? 0;

  await recordAuditLog(prisma, {
    actorId: actor.userId,
    action: "attendance.auto_closed",
    entityType: "attendance",
    afterData: { closedCount },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return { closedCount };
}

export async function listAttendance(
  query: ListAttendanceQuery,
  actor: AuthContext
) {
  const where: Prisma.attendanceWhereInput = {};

  if (actor.role === "trainer") {
    const trainer = await prisma.trainers.findUnique({
      where: { user_id: actor.userId },
      select: { id: true },
    });
    if (!trainer) {
      return { items: [], total: 0, page: query.page, limit: query.limit };
    }
    where.members = {
      member_trainer_assignments: {
        some: {
          trainer_id: trainer.id,
          OR: [{ end_date: null }, { end_date: { gte: new Date() } }],
        },
      },
    };
  }

  if (query.memberId) {
    const memberId = parseBigIntId(query.memberId, "member ID");
    await assertTrainerCanAccessMember(memberId, actor);
    where.member_id = memberId;
  }

  if (query.fromDate || query.toDate) {
    where.local_date = {
      ...(query.fromDate ? { gte: parseDateOnly(query.fromDate) } : {}),
      ...(query.toDate ? { lte: parseDateOnly(query.toDate) } : {}),
    };
  }

  if (query.method) {
    where.check_in_method = query.method;
  }

  if (query.openOnly) {
    where.checked_out_at = null;
  }

  const skip = (query.page - 1) * query.limit;
  const total = await prisma.attendance.count({ where });
  const rows = await prisma.attendance.findMany({
    where,
    orderBy: [{ local_date: query.sortOrder }, { checked_in_at: query.sortOrder }],
    skip,
    take: query.limit,
    include: ATTENDANCE_INCLUDE,
  });

  return {
    items: rows.map(formatAttendance),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function listOwnAttendance(
  query: ListAttendanceQuery,
  actor: AuthContext
) {
  const member = await prisma.members.findUnique({
    where: { user_id: actor.userId },
    select: { id: true },
  });
  if (!member) {
    throw new NotFoundError("Member profile not found for this account");
  }

  const where: Prisma.attendanceWhereInput = { member_id: member.id };
  if (query.fromDate || query.toDate) {
    where.local_date = {
      ...(query.fromDate ? { gte: parseDateOnly(query.fromDate) } : {}),
      ...(query.toDate ? { lte: parseDateOnly(query.toDate) } : {}),
    };
  }

  const skip = (query.page - 1) * query.limit;
  const total = await prisma.attendance.count({ where });
  const rows = await prisma.attendance.findMany({
    where,
    orderBy: [{ local_date: query.sortOrder }, { checked_in_at: query.sortOrder }],
    skip,
    take: query.limit,
    include: ATTENDANCE_INCLUDE,
  });

  return {
    items: rows.map(formatAttendance),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function getMemberAttendanceStats(
  memberId: bigint,
  actor: AuthContext
) {
  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: { id: true, user_id: true },
  });
  if (!member) {
    throw new NotFoundError("Member not found");
  }

  const isSelf = member.user_id === actor.userId;
  if (!isSelf) {
    if (!actor.permissions.has("attendance.view")) {
      throw new ForbiddenError(
        "You do not have permission to view attendance stats"
      );
    }
    await assertTrainerCanAccessMember(memberId, actor);
  }

  const stats = await prisma.v_member_attendance_stats.findFirst({
    where: { member_id: memberId },
  });

  return {
    memberId: memberId.toString(),
    totalVisits: stats?.total_visits ?? 0,
    visitsThisWeek: stats?.visits_this_week ?? 0,
    visitsThisMonth: stats?.visits_this_month ?? 0,
    lastVisit: stats?.last_visit ?? null,
    avgVisitsPerWeek: stats?.avg_visits_per_week ?? "0",
  };
}

export async function getOwnAttendanceStats(actor: AuthContext) {
  const member = await prisma.members.findUnique({
    where: { user_id: actor.userId },
    select: { id: true },
  });
  if (!member) {
    throw new NotFoundError("Member profile not found for this account");
  }
  return getMemberAttendanceStats(member.id, actor);
}

export async function getTodayAttendance(actor: AuthContext) {
  if (actor.role === "trainer") {
    const trainer = await prisma.trainers.findUnique({
      where: { user_id: actor.userId },
      select: { id: true },
    });
    if (!trainer) return [];
    const assigned = await prisma.member_trainer_assignments.findMany({
      where: {
        trainer_id: trainer.id,
        OR: [{ end_date: null }, { end_date: { gte: new Date() } }],
      },
      select: { member_id: true },
    });
    const ids = assigned.map((a) => a.member_id);
    if (ids.length === 0) return [];
    const rows = await prisma.v_today_checkins.findMany({
      where: { member_id: { in: ids } },
      orderBy: { checked_in_at: "desc" },
    });
    return rows.map((r) => ({
      id: r.id?.toString() ?? null,
      memberId: r.member_id?.toString() ?? null,
      membershipCode: r.membership_code,
      fullName: r.full_name,
      checkedInAt: r.checked_in_at,
      checkedOutAt: r.checked_out_at,
      checkInMethod: r.check_in_method,
      autoClosed: r.auto_closed,
    }));
  }

  const rows = await prisma.v_today_checkins.findMany({
    orderBy: { checked_in_at: "desc" },
  });

  return rows.map((r) => ({
    id: r.id?.toString() ?? null,
    memberId: r.member_id?.toString() ?? null,
    membershipCode: r.membership_code,
    fullName: r.full_name,
    checkedInAt: r.checked_in_at,
    checkedOutAt: r.checked_out_at,
    checkInMethod: r.check_in_method,
    autoClosed: r.auto_closed,
  }));
}

export async function getGymBusySummary() {
  const busyNow = await prisma.v_gym_busy_now.findFirst();
  const busyByHour = await prisma.v_busy_by_hour.findMany({
    orderBy: [{ weekday: "asc" }, { hour: "asc" }],
  });

  return {
    now: busyNow
      ? {
          insideNow: busyNow.inside_now ?? 0,
          capacity: busyNow.capacity,
          pctFull: busyNow.pct_full,
          level: busyNow.level ?? "unknown",
        }
      : { insideNow: 0, capacity: null, pctFull: null, level: "unknown" },
    byHour: busyByHour.map((b) => ({
      weekday: b.weekday,
      hour: b.hour,
      avgCheckins: b.avg_checkins,
    })),
  };
}

export async function getGymInfo() {
  const settings = await prisma.gym_settings.findUnique({
    where: { id: 1 },
    select: {
      gym_name: true,
      logo_url: true,
      phone: true,
      address: true,
      opening_time: true,
      closing_time: true,
      default_language: true,
    },
  });

  if (!settings) {
    throw new NotFoundError("Gym settings not configured");
  }

  return {
    gym_name: settings.gym_name,
    logo_url: settings.logo_url,
    phone: settings.phone,
    address: settings.address,
    opening_time: settings.opening_time.toISOString().slice(11, 16),
    closing_time: settings.closing_time.toISOString().slice(11, 16),
    languages: ["en", "am", "om"] as const,
    default_language: settings.default_language,
  };
}

export async function validateQrToken(input: ValidateQrInput) {
  const tokenHash = hashQrToken(input.token);
  const qr = await prisma.qr_tokens.findFirst({
    where: { token_hash: tokenHash, is_active: true },
    select: { id: true },
  });

  if (!qr) {
    return { valid: false as const };
  }

  const settings = await prisma.gym_settings.findUnique({
    where: { id: 1 },
    select: { gym_name: true },
  });

  return {
    valid: true as const,
    gym_name: settings?.gym_name ?? "Gym",
  };
}

export async function getCheckinStatus(actor: AuthContext) {
  const member = await prisma.members.findUnique({
    where: { user_id: actor.userId },
    select: { id: true },
  });
  if (!member) {
    throw new ForbiddenError("Member profile is required");
  }

  const today = getGymTodayDate();
  const record = await prisma.attendance.findUnique({
    where: {
      member_id_local_date: {
        member_id: member.id,
        local_date: today,
      },
    },
    include: ATTENDANCE_INCLUDE,
  });

  if (!record) {
    return {
      state: "not_checked_in" as const,
      attendance: null,
    };
  }

  return {
    state: record.checked_out_at
      ? ("checked_out" as const)
      : ("checked_in" as const),
    attendance: formatAttendance(record),
  };
}

export async function listCheckinAttempts(query: ListCheckinAttemptsQuery) {
  const where: Prisma.checkin_attemptsWhereInput = {};

  if (query.result) {
    where.result = query.result;
  }

  if (query.memberId) {
    where.member_id = parseBigIntId(query.memberId, "member_id");
  }

  if (query.from || query.to) {
    where.attempted_at = {
      ...(query.from
        ? { gte: new Date(`${query.from}T00:00:00.000+03:00`) }
        : {}),
      ...(query.to
        ? { lte: new Date(`${query.to}T23:59:59.999+03:00`) }
        : {}),
    };
  }

  const skip = (query.page - 1) * query.limit;
  const total = await prisma.checkin_attempts.count({ where });
  const rows = await prisma.checkin_attempts.findMany({
    where,
    orderBy: [{ attempted_at: "desc" }, { id: "desc" }],
    skip,
    take: query.limit,
    include: {
      members: {
        select: {
          id: true,
          membership_code: true,
          users_members_user_idTousers: {
            select: { full_name: true, phone: true, photo_url: true },
          },
        },
      },
      users: {
        select: { id: true, full_name: true },
      },
    },
  });

  return {
    items: rows.map((r) => ({
      id: r.id.toString(),
      member: r.members
        ? {
            id: r.members.id.toString(),
            membership_code: r.members.membership_code,
            full_name: r.members.users_members_user_idTousers.full_name,
            phone: r.members.users_members_user_idTousers.phone,
            photo_url: r.members.users_members_user_idTousers.photo_url,
          }
        : null,
      attempted_at: r.attempted_at,
      method: r.method,
      result: r.result,
      recorded_by: r.users
        ? { id: r.users.id.toString(), full_name: r.users.full_name }
        : null,
    })),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function getActiveQrCode() {
  const qr = await prisma.qr_tokens.findFirst({
    where: { is_active: true },
    select: {
      id: true,
      token_hash: true,
      is_active: true,
      created_at: true,
    },
  });

  if (!qr) {
    throw new NotFoundError(
      "No active QR code found. Please rotate the QR code first."
    );
  }

  const rawToken = deriveQrToken(qr.id, qr.created_at);
  const expectedHash = hashQrToken(rawToken);
  if (expectedHash !== qr.token_hash) {
    throw new ConflictError(
      "Active QR token uses legacy random format and cannot be reconstructed. Please rotate the QR code via POST /api/v1/qr/rotate.",
      { code: "QR_ROTATION_REQUIRED" }
    );
  }

  return {
    id: qr.id.toString(),
    is_active: qr.is_active,
    created_at: qr.created_at,
    qr_url: buildQrUrl(rawToken),
  };
}
