import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit/audit-log";

export interface JobResult {
  job: string;
  affected: number;
  ran_at: Date;
}

export const CLEANUP_RETENTION_DAYS = 30;

export function getCleanupCutoffDate(now = new Date()): Date {
  return new Date(now.getTime() - CLEANUP_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

async function recordCronOutcome(params: {
  action: "cron.auto_close_visits" | "cron.cleanup";
  entityId: string;
  afterData: Record<string, unknown>;
}): Promise<void> {
  await recordAuditLog(prisma, {
    actorId: null,
    action: params.action,
    entityType: "cron_job",
    entityId: params.entityId,
    afterData: params.afterData,
  });
}

async function recordCronFailureBestEffort(
  action: "cron.auto_close_visits" | "cron.cleanup",
  entityId: string,
  ranAt: Date
): Promise<void> {
  try {
    await recordCronOutcome({
      action,
      entityId,
      afterData: {
        job: entityId,
        affected: 0,
        ran_at: ranAt.toISOString(),
        outcome: "failure",
      },
    });
  } catch {
    // Preserve original job error if failure-audit write also fails
  }
}

export async function runAutoCloseVisitsJob(): Promise<JobResult> {
  const ranAt = new Date();
  let affected = 0;

  try {
    const rows = await prisma.$queryRaw<
      Array<{ auto_close_open_visits: number }>
    >`SELECT auto_close_open_visits()`;
    affected = Number(rows[0]?.auto_close_open_visits ?? 0);
  } catch (err) {
    await recordCronFailureBestEffort(
      "cron.auto_close_visits",
      "auto-close-visits",
      ranAt
    );
    throw err;
  }

  await recordCronOutcome({
    action: "cron.auto_close_visits",
    entityId: "auto-close-visits",
    afterData: {
      job: "auto-close-visits",
      affected,
      ran_at: ranAt.toISOString(),
      outcome: "success",
    },
  });

  return {
    job: "auto-close-visits",
    affected,
    ran_at: ranAt,
  };
}

export async function runCleanupJob(): Promise<JobResult> {
  const ranAt = new Date();
  let deletedAuthCodes = 0;
  let deletedRefreshTokens = 0;

  try {
    const counts = await prisma.$transaction(async (tx) => {
      const authCodesCount = await tx.$executeRaw`
        DELETE FROM auth_codes
        WHERE expires_at <= now() - interval '30 days'
           OR consumed_at <= now() - interval '30 days'
      `;

      const refreshTokensCount = await tx.$executeRaw`
        DELETE FROM refresh_tokens
        WHERE expires_at <= now() - interval '30 days'
           OR revoked_at <= now() - interval '30 days'
      `;

      return {
        authCodesCount: Number(authCodesCount),
        refreshTokensCount: Number(refreshTokensCount),
      };
    });

    deletedAuthCodes = counts.authCodesCount;
    deletedRefreshTokens = counts.refreshTokensCount;
  } catch (err) {
    await recordCronFailureBestEffort("cron.cleanup", "cleanup", ranAt);
    throw err;
  }

  const affected = deletedAuthCodes + deletedRefreshTokens;

  await recordCronOutcome({
    action: "cron.cleanup",
    entityId: "cleanup",
    afterData: {
      job: "cleanup",
      affected,
      auth_codes_deleted: deletedAuthCodes,
      refresh_tokens_deleted: deletedRefreshTokens,
      retention_days: CLEANUP_RETENTION_DAYS,
      ran_at: ranAt.toISOString(),
      outcome: "success",
    },
  });

  return {
    job: "cleanup",
    affected,
    ran_at: ranAt,
  };
}
