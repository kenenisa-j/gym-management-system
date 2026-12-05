import { createHash, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import { NotFoundError, UnauthorizedError } from "@/lib/errors/app-error";
import {
  ListNotificationsQuery,
  PushTokenInput,
} from "@/validators/notifications";

function formatNotification(row: {
  id: bigint;
  type: string;
  title: string;
  body: string | null;
  data: unknown;
  is_read: boolean;
  read_at: Date | null;
  created_at: Date;
}) {
  return {
    id: row.id.toString(),
    type: row.type,
    title: row.title,
    body: row.body,
    data: row.data ?? {},
    is_read: row.is_read,
    read_at: row.read_at,
    created_at: row.created_at,
  };
}

export async function listMyNotifications(
  query: ListNotificationsQuery,
  actor: AuthContext
) {
  const where = {
    user_id: actor.userId,
    ...(query.unread_only === true ? { is_read: false } : {}),
  };

  const skip = (query.page - 1) * query.page_size;
  const [total, rows] = await Promise.all([
    prisma.notifications.count({ where }),
    prisma.notifications.findMany({
      where,
      orderBy: [{ created_at: "desc" }, { id: "desc" }],
      skip,
      take: query.page_size,
      select: {
        id: true,
        type: true,
        title: true,
        body: true,
        data: true,
        is_read: true,
        read_at: true,
        created_at: true,
      },
    }),
  ]);

  return {
    items: rows.map(formatNotification),
    total,
    page: query.page,
    limit: query.page_size,
  };
}

export async function getUnreadNotificationCount(actor: AuthContext) {
  const unread = await prisma.notifications.count({
    where: {
      user_id: actor.userId,
      is_read: false,
    },
  });
  return { unread };
}

export async function markNotificationRead(
  notificationId: bigint,
  actor: AuthContext
) {
  const existing = await prisma.notifications.findFirst({
    where: {
      id: notificationId,
      user_id: actor.userId,
    },
    select: { id: true, is_read: true, read_at: true },
  });

  if (!existing) {
    throw new NotFoundError("Notification not found");
  }

  if (existing.is_read) {
    return {
      id: existing.id.toString(),
      is_read: true,
      read_at: existing.read_at,
    };
  }

  const now = new Date();
  await prisma.notifications.updateMany({
    where: {
      id: notificationId,
      user_id: actor.userId,
      is_read: false,
    },
    data: {
      is_read: true,
      read_at: now,
    },
  });

  return {
    id: existing.id.toString(),
    is_read: true,
    read_at: now,
  };
}

export async function markAllNotificationsRead(actor: AuthContext) {
  const now = new Date();
  const result = await prisma.notifications.updateMany({
    where: {
      user_id: actor.userId,
      is_read: false,
    },
    data: {
      is_read: true,
      read_at: now,
    },
  });

  return { updated_count: result.count };
}

export async function registerPushToken(
  input: PushTokenInput,
  actor: AuthContext
) {
  const now = new Date();
  await prisma.push_tokens.upsert({
    where: { token: input.token },
    create: {
      user_id: actor.userId,
      token: input.token,
      platform: input.platform,
      last_seen_at: now,
    },
    update: {
      user_id: actor.userId,
      platform: input.platform,
      last_seen_at: now,
    },
  });

  return {
    registered: true,
    platform: input.platform,
  };
}

export async function removePushToken(token: string, actor: AuthContext) {
  const deleted = await prisma.push_tokens.deleteMany({
    where: {
      token,
      user_id: actor.userId,
    },
  });

  if (deleted.count === 0) {
    throw new NotFoundError("Push token not found");
  }

  return { removed: true };
}

export function verifyCronAuthorization(
  authorizationHeader: string | null
): void {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  if (!expectedSecret) {
    throw new UnauthorizedError("Cron authentication is not configured");
  }

  if (!authorizationHeader) {
    throw new UnauthorizedError("Missing Authorization header");
  }

  const [scheme, providedSecret] = authorizationHeader.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !providedSecret) {
    throw new UnauthorizedError("Invalid Authorization header format");
  }

  const expectedDigest = createHash("sha256").update(expectedSecret).digest();
  const providedDigest = createHash("sha256")
    .update(providedSecret.trim())
    .digest();

  if (
    expectedDigest.length !== providedDigest.length ||
    !timingSafeEqual(expectedDigest, providedDigest)
  ) {
    throw new UnauthorizedError("Invalid cron credentials");
  }
}

export async function runExpiryNotificationsJob() {
  const rows = await prisma.$queryRaw<
    Array<{ generate_expiry_notifications: number }>
  >`SELECT generate_expiry_notifications()`;

  const created = Number(rows[0]?.generate_expiry_notifications ?? 0);
  return { created };
}
