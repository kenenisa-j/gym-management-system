import { Prisma, PrismaClient } from "@/generated/prisma/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

export interface AuditLogInput {
  actorId?: bigint | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeData?: unknown;
  afterData?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function recordAuditLog(
  db: DbClient,
  input: AuditLogInput
): Promise<void> {
  await db.audit_logs.create({
    data: {
      actor_id: input.actorId ?? null,
      action: input.action,
      entity_type: input.entityType,
      entity_id: input.entityId ?? null,
      before_data:
        input.beforeData !== undefined
          ? (input.beforeData as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      after_data:
        input.afterData !== undefined
          ? (input.afterData as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      ip_address: input.ipAddress ?? null,
      user_agent: input.userAgent ?? null,
    },
  });
}
