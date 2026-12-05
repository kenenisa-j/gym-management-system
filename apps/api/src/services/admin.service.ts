import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import { NotFoundError, ValidationError } from "@/lib/errors/app-error";
import { ClientMetadata } from "@/lib/http/request";
import { recordAuditLog } from "@/lib/audit/audit-log";
import { parseBigIntId } from "@/validators/users-staff";
import {
  ListAuditLogsQuery,
  UpdateSettingsInput,
} from "@/validators/admin";

function formatTimeHm(date: Date): string {
  return date.toISOString().slice(11, 16);
}

function parseTimeToDbDate(timeStr: string): Date {
  const normalized = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
  return new Date(`1970-01-01T${normalized}.000Z`);
}

function formatSettings(s: {
  gym_name: string;
  logo_url: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  currency: string;
  timezone: string;
  default_language: string;
  capacity: number | null;
  opening_time: Date;
  closing_time: Date;
  grace_days: number;
  auto_close_open_visits: boolean;
  busy_quiet_below_pct: number;
  busy_busy_above_pct: number;
}) {
  return {
    gym_name: s.gym_name,
    logo_url: s.logo_url,
    phone: s.phone,
    email: s.email,
    address: s.address,
    currency: s.currency,
    timezone: s.timezone,
    default_language: s.default_language,
    capacity: s.capacity,
    opening_time: formatTimeHm(s.opening_time),
    closing_time: formatTimeHm(s.closing_time),
    grace_days: s.grace_days,
    auto_close_open_visits: s.auto_close_open_visits,
    busy_quiet_below_pct: s.busy_quiet_below_pct,
    busy_busy_above_pct: s.busy_busy_above_pct,
  };
}

export async function getSettings() {
  const settings = await prisma.gym_settings.findUnique({
    where: { id: 1 },
  });

  if (!settings) {
    throw new NotFoundError("Gym settings not configured");
  }

  return formatSettings(settings);
}

export async function updateSettings(
  input: UpdateSettingsInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.gym_settings.findUnique({
      where: { id: 1 },
    });

    if (!existing) {
      throw new NotFoundError("Gym settings not configured");
    }

    const nextQuiet =
      input.busy_quiet_below_pct ?? existing.busy_quiet_below_pct;
    const nextBusy =
      input.busy_busy_above_pct ?? existing.busy_busy_above_pct;
    if (nextQuiet >= nextBusy) {
      throw new ValidationError(
        "busy_quiet_below_pct must be strictly less than busy_busy_above_pct"
      );
    }

    const saved = await tx.gym_settings.update({
      where: { id: 1 },
      data: {
        ...(input.gym_name !== undefined ? { gym_name: input.gym_name } : {}),
        ...(input.logo_url !== undefined ? { logo_url: input.logo_url } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.default_language !== undefined
          ? { default_language: input.default_language }
          : {}),
        ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
        ...(input.opening_time !== undefined
          ? { opening_time: parseTimeToDbDate(input.opening_time) }
          : {}),
        ...(input.closing_time !== undefined
          ? { closing_time: parseTimeToDbDate(input.closing_time) }
          : {}),
        ...(input.grace_days !== undefined
          ? { grace_days: input.grace_days }
          : {}),
        ...(input.auto_close_open_visits !== undefined
          ? { auto_close_open_visits: input.auto_close_open_visits }
          : {}),
        ...(input.busy_quiet_below_pct !== undefined
          ? { busy_quiet_below_pct: input.busy_quiet_below_pct }
          : {}),
        ...(input.busy_busy_above_pct !== undefined
          ? { busy_busy_above_pct: input.busy_busy_above_pct }
          : {}),
        updated_by: actor.userId,
      },
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "settings.updated",
      entityType: "gym_settings",
      entityId: "1",
      beforeData: formatSettings(existing),
      afterData: formatSettings(saved),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return saved;
  });

  return formatSettings(updated);
}

export async function listAuditLogs(query: ListAuditLogsQuery) {
  const where: Prisma.audit_logsWhereInput = {};

  if (query.entityType) {
    where.entity_type = query.entityType;
  }
  if (query.entityId) {
    where.entity_id = query.entityId;
  }
  if (query.actorId) {
    where.actor_id = parseBigIntId(query.actorId, "actor_id");
  }
  if (query.from || query.to) {
    where.created_at = {
      ...(query.from
        ? { gte: new Date(`${query.from}T00:00:00.000+03:00`) }
        : {}),
      ...(query.to
        ? { lte: new Date(`${query.to}T23:59:59.999+03:00`) }
        : {}),
    };
  }

  const skip = (query.page - 1) * query.limit;
  const total = await prisma.audit_logs.count({ where });
  const rows = await prisma.audit_logs.findMany({
    where,
    orderBy: [{ created_at: "desc" }, { id: "desc" }],
    skip,
    take: query.limit,
    include: {
      users: {
        select: { id: true, full_name: true },
      },
    },
  });

  return {
    items: rows.map((r) => ({
      id: r.id.toString(),
      actor: r.users
        ? { id: r.users.id.toString(), full_name: r.users.full_name }
        : null,
      action: r.action,
      entity_type: r.entity_type,
      entity_id: r.entity_id,
      before_data: r.before_data,
      after_data: r.after_data,
      created_at: r.created_at,
    })),
    total,
    page: query.page,
    limit: query.limit,
  };
}
