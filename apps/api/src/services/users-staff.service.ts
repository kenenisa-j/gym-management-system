import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors/app-error";
import { ClientMetadata } from "@/lib/http/request";
import { hashPassword } from "@/lib/security/password";
import { recordAuditLog } from "@/lib/audit/audit-log";
import {
  AssignStaffRoleInput,
  CreateStaffInput,
  ListStaffQuery,
  ListUsersQuery,
  UpdateRolePermissionsInput,
  UpdateStaffInput,
  UpdateStaffStatusInput,
  UpdateUserInput,
  UpdateUserStatusInput,
} from "@/validators/users-staff";

const USER_SAFE_SELECT = {
  id: true,
  full_name: true,
  phone: true,
  email: true,
  photo_url: true,
  preferred_language: true,
  status: true,
  activated_at: true,
  last_login_at: true,
  failed_login_count: true,
  locked_until: true,
  created_at: true,
  updated_at: true,
  roles: {
    select: {
      id: true,
      code: true,
      name: true,
      role_permissions: {
        select: {
          permissions: {
            select: { code: true },
          },
        },
      },
    },
  },
  staff_profiles: {
    select: {
      job_title: true,
      employment_status: true,
      hired_on: true,
      notes: true,
      trainers: {
        select: {
          id: true,
          specialization: true,
          bio: true,
          is_active: true,
        },
      },
    },
  },
  members_members_user_idTousers: {
    select: {
      id: true,
      membership_code: true,
      manual_status: true,
    },
  },
} satisfies Prisma.usersSelect;

type SelectedUser = Prisma.usersGetPayload<{ select: typeof USER_SAFE_SELECT }>;

function formatUser(user: SelectedUser) {
  return {
    id: user.id.toString(),
    fullName: user.full_name,
    phone: user.phone,
    email: user.email,
    photoUrl: user.photo_url,
    preferredLanguage: user.preferred_language,
    status: user.status,
    activatedAt: user.activated_at,
    lastLoginAt: user.last_login_at,
    isLocked: Boolean(user.locked_until && user.locked_until > new Date()),
    lockedUntil: user.locked_until,
    createdAt: user.created_at,
    updatedAt: user.updated_at,
    role: {
      id: user.roles.id,
      code: user.roles.code,
      name: user.roles.name,
    },
    permissions: user.roles.role_permissions.map((rp) => rp.permissions.code),
    staffProfile: user.staff_profiles
      ? {
          jobTitle: user.staff_profiles.job_title,
          employmentStatus: user.staff_profiles.employment_status,
          hiredOn: user.staff_profiles.hired_on,
          notes: user.staff_profiles.notes,
          trainer: user.staff_profiles.trainers
            ? {
                id: user.staff_profiles.trainers.id.toString(),
                specialization: user.staff_profiles.trainers.specialization,
                bio: user.staff_profiles.trainers.bio,
                isActive: user.staff_profiles.trainers.is_active,
              }
            : null,
        }
      : null,
    member: user.members_members_user_idTousers
      ? {
          id: user.members_members_user_idTousers.id.toString(),
          membershipCode: user.members_members_user_idTousers.membership_code,
          manualStatus: user.members_members_user_idTousers.manual_status,
        }
      : null,
  };
}

async function ensureUniquePhoneAndEmail(
  phone?: string,
  email?: string | null,
  excludeUserId?: bigint
) {
  if (phone) {
    const existingPhone = await prisma.users.findFirst({
      where: {
        phone,
        ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
      },
      select: { id: true },
    });
    if (existingPhone) {
      throw new ConflictError("A user with this phone number already exists");
    }
  }

  if (email) {
    const existingEmail = await prisma.users.findFirst({
      where: {
        email: { equals: email, mode: "insensitive" },
        ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
      },
      select: { id: true },
    });
    if (existingEmail) {
      throw new ConflictError("A user with this email address already exists");
    }
  }
}

function assertCanManageTargetRole(actor: AuthContext, targetRoleCode: string) {
  if (targetRoleCode === "owner" && actor.role !== "owner") {
    throw new ForbiddenError("Only an owner can manage owner accounts");
  }
}

export async function listUsers(query: ListUsersQuery) {
  const where: Prisma.usersWhereInput = {};

  if (query.search) {
    const term = query.search.trim();
    where.OR = [
      { full_name: { contains: term, mode: "insensitive" } },
      { phone: { contains: term } },
      { email: { contains: term, mode: "insensitive" } },
    ];
  }

  if (query.role) {
    where.roles = { code: query.role };
  }

  if (query.status) {
    where.status = query.status;
  }

  if (query.activated !== undefined) {
    where.activated_at = query.activated ? { not: null } : null;
  }

  const orderByMap: Record<
    ListUsersQuery["sortBy"],
    Prisma.usersOrderByWithRelationInput
  > = {
    createdAt: { created_at: query.sortOrder },
    fullName: { full_name: query.sortOrder },
    lastLoginAt: { last_login_at: query.sortOrder },
  };

  const skip = (query.page - 1) * query.limit;

  const [total, rows] = await Promise.all([
    prisma.users.count({ where }),
    prisma.users.findMany({
      where,
      orderBy: orderByMap[query.sortBy],
      skip,
      take: query.limit,
      select: USER_SAFE_SELECT,
    }),
  ]);

  return {
    items: rows.map(formatUser),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function getUserById(userId: bigint, actor: AuthContext) {
  if (actor.userId !== userId && !actor.permissions.has("staff.manage")) {
    throw new ForbiddenError("You do not have permission to view this user");
  }

  const user = await prisma.users.findUnique({
    where: { id: userId },
    select: USER_SAFE_SELECT,
  });

  if (!user) {
    throw new NotFoundError("User not found");
  }

  return formatUser(user);
}

export async function updateUser(
  userId: bigint,
  input: UpdateUserInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const isSelf = actor.userId === userId;
  if (!isSelf && !actor.permissions.has("staff.manage")) {
    throw new ForbiddenError("You do not have permission to update this user");
  }

  const existing = await prisma.users.findUnique({
    where: { id: userId },
    include: { roles: { select: { code: true } } },
  });

  if (!existing) {
    throw new NotFoundError("User not found");
  }

  if (!isSelf) {
    assertCanManageTargetRole(actor, existing.roles.code);
  }

  await ensureUniquePhoneAndEmail(input.phone, input.email, userId);

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.users.update({
      where: { id: userId },
      data: {
        ...(input.fullName !== undefined ? { full_name: input.fullName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.photoUrl !== undefined ? { photo_url: input.photoUrl } : {}),
        ...(input.preferredLanguage !== undefined
          ? { preferred_language: input.preferredLanguage }
          : {}),
      },
      select: USER_SAFE_SELECT,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "user.updated",
      entityType: "user",
      entityId: userId.toString(),
      beforeData: {
        fullName: existing.full_name,
        phone: existing.phone,
        email: existing.email,
        preferredLanguage: existing.preferred_language,
      },
      afterData: input,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return user;
  });

  return formatUser(updated);
}

export async function updateUserStatus(
  userId: bigint,
  input: UpdateUserStatusInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  if (actor.userId === userId && input.status === "disabled") {
    throw new ForbiddenError("You cannot disable your own account");
  }

  const existing = await prisma.users.findUnique({
    where: { id: userId },
    include: { roles: { select: { code: true } } },
  });

  if (!existing) {
    throw new NotFoundError("User not found");
  }

  assertCanManageTargetRole(actor, existing.roles.code);

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.users.update({
      where: { id: userId },
      data: { status: input.status },
      select: USER_SAFE_SELECT,
    });

    let revokedSessions = 0;
    if (input.status === "disabled") {
      const res = await tx.refresh_tokens.updateMany({
        where: { user_id: userId, revoked_at: null },
        data: { revoked_at: now },
      });
      revokedSessions = res.count;
    }

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "user.status_updated",
      entityType: "user",
      entityId: userId.toString(),
      beforeData: { status: existing.status },
      afterData: {
        status: input.status,
        reason: input.reason ?? null,
        revokedSessions,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return user;
  });

  return formatUser(updated);
}

export async function unlockUserAccount(
  userId: bigint,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const existing = await prisma.users.findUnique({
    where: { id: userId },
    include: { roles: { select: { code: true } } },
  });

  if (!existing) {
    throw new NotFoundError("User not found");
  }

  assertCanManageTargetRole(actor, existing.roles.code);

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.users.update({
      where: { id: userId },
      data: { failed_login_count: 0, locked_until: null },
      select: USER_SAFE_SELECT,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "user.unlocked",
      entityType: "user",
      entityId: userId.toString(),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return user;
  });

  return formatUser(updated);
}

export async function listUserSessions(userId: bigint, actor: AuthContext) {
  if (actor.userId !== userId && !actor.permissions.has("staff.manage")) {
    throw new ForbiddenError("You do not have permission to view these sessions");
  }

  const user = await prisma.users.findUnique({
    where: { id: userId },
    select: { id: true },
  });
  if (!user) {
    throw new NotFoundError("User not found");
  }

  const sessions = await prisma.refresh_tokens.findMany({
    where: {
      user_id: userId,
      revoked_at: null,
      expires_at: { gt: new Date() },
    },
    orderBy: { created_at: "desc" },
    select: {
      id: true,
      device_info: true,
      created_at: true,
      expires_at: true,
    },
  });

  return sessions.map((s) => ({
    id: s.id.toString(),
    deviceInfo: s.device_info,
    createdAt: s.created_at,
    expiresAt: s.expires_at,
  }));
}

export async function revokeUserSession(
  userId: bigint,
  sessionId: bigint,
  actor: AuthContext,
  meta: ClientMetadata
) {
  if (actor.userId !== userId && !actor.permissions.has("staff.manage")) {
    throw new ForbiddenError("You do not have permission to revoke this session");
  }

  const session = await prisma.refresh_tokens.findFirst({
    where: { id: sessionId, user_id: userId },
    select: { id: true, revoked_at: true },
  });

  if (!session) {
    throw new NotFoundError("Session not found");
  }

  if (session.revoked_at !== null) {
    return { revoked: true };
  }

  await prisma.$transaction(async (tx) => {
    await tx.refresh_tokens.update({
      where: { id: session.id },
      data: { revoked_at: new Date() },
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "user.session_revoked",
      entityType: "refresh_token",
      entityId: session.id.toString(),
      afterData: { targetUserId: userId.toString() },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  });

  return { revoked: true };
}

export async function revokeAllUserSessions(
  userId: bigint,
  actor: AuthContext,
  meta: ClientMetadata
) {
  if (actor.userId !== userId && !actor.permissions.has("staff.manage")) {
    throw new ForbiddenError(
      "You do not have permission to revoke sessions for this user"
    );
  }

  const user = await prisma.users.findUnique({
    where: { id: userId },
    select: { id: true },
  });
  if (!user) {
    throw new NotFoundError("User not found");
  }

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.refresh_tokens.updateMany({
      where: { user_id: userId, revoked_at: null },
      data: { revoked_at: new Date() },
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "user.sessions_revoked_all",
      entityType: "user",
      entityId: userId.toString(),
      afterData: { revokedCount: updated.count },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  });

  return { revokedCount: result.count };
}

// =====================================================================
// STAFF MANAGEMENT
// =====================================================================

export async function listStaff(query: ListStaffQuery) {
  const where: Prisma.staff_profilesWhereInput = {};

  const userWhere: Prisma.usersWhereInput = {};
  if (query.search) {
    const term = query.search.trim();
    userWhere.OR = [
      { full_name: { contains: term, mode: "insensitive" } },
      { phone: { contains: term } },
      { email: { contains: term, mode: "insensitive" } },
    ];
  }
  if (query.role) {
    userWhere.roles = { code: query.role };
  }
  if (query.status) {
    userWhere.status = query.status;
  }
  if (Object.keys(userWhere).length > 0) {
    where.users = userWhere;
  }

  if (query.employmentStatus) {
    where.employment_status = query.employmentStatus;
  }

  const orderByMap: Record<
    ListStaffQuery["sortBy"],
    Prisma.staff_profilesOrderByWithRelationInput
  > = {
    createdAt: { users: { created_at: query.sortOrder } },
    fullName: { users: { full_name: query.sortOrder } },
    hiredOn: { hired_on: query.sortOrder },
  };

  const skip = (query.page - 1) * query.limit;

  const [total, rows] = await Promise.all([
    prisma.staff_profiles.count({ where }),
    prisma.staff_profiles.findMany({
      where,
      orderBy: orderByMap[query.sortBy],
      skip,
      take: query.limit,
      select: {
        users: {
          select: USER_SAFE_SELECT,
        },
      },
    }),
  ]);

  return {
    items: rows.map((r) => formatUser(r.users)),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function createStaff(
  input: CreateStaffInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  assertCanManageTargetRole(actor, input.roleCode);
  await ensureUniquePhoneAndEmail(input.phone, input.email);

  const role = await prisma.roles.findUnique({
    where: { code: input.roleCode },
    select: { id: true, code: true, name: true },
  });
  if (!role) {
    throw new ValidationError(`Role '${input.roleCode}' does not exist`);
  }

  const passwordHash = input.password
    ? await hashPassword(input.password)
    : null;
  const now = new Date();

  const createdUser = await prisma.$transaction(async (tx) => {
    const user = await tx.users.create({
      data: {
        role_id: role.id,
        full_name: input.fullName,
        phone: input.phone,
        email: input.email ?? null,
        preferred_language: input.preferredLanguage,
        password_hash: passwordHash,
        status: "active",
        activated_at: passwordHash ? now : null,
      },
    });

    await tx.staff_profiles.create({
      data: {
        user_id: user.id,
        job_title: input.jobTitle ?? null,
        employment_status: input.employmentStatus,
        hired_on: input.hiredOn ? new Date(`${input.hiredOn}T00:00:00Z`) : null,
        notes: input.notes ?? null,
      },
    });

    if (input.roleCode === "trainer" || input.trainerProfile) {
      await tx.trainers.create({
        data: {
          user_id: user.id,
          specialization: input.trainerProfile?.specialization ?? null,
          bio: input.trainerProfile?.bio ?? null,
          is_active: input.trainerProfile?.isActive ?? true,
        },
      });
    }

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "staff.created",
      entityType: "user",
      entityId: user.id.toString(),
      afterData: {
        roleCode: role.code,
        jobTitle: input.jobTitle ?? null,
        employmentStatus: input.employmentStatus,
        activated: Boolean(passwordHash),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return tx.users.findUniqueOrThrow({
      where: { id: user.id },
      select: USER_SAFE_SELECT,
    });
  });

  return formatUser(createdUser);
}

export async function getStaffById(userId: bigint) {
  const staff = await prisma.staff_profiles.findUnique({
    where: { user_id: userId },
    select: {
      users: { select: USER_SAFE_SELECT },
    },
  });

  if (!staff) {
    throw new NotFoundError("Staff member not found");
  }

  return formatUser(staff.users);
}

export async function updateStaff(
  userId: bigint,
  input: UpdateStaffInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const existing = await prisma.staff_profiles.findUnique({
    where: { user_id: userId },
    include: {
      users: { include: { roles: { select: { code: true } } } },
      trainers: true,
    },
  });

  if (!existing) {
    throw new NotFoundError("Staff member not found");
  }

  assertCanManageTargetRole(actor, existing.users.roles.code);
  await ensureUniquePhoneAndEmail(input.phone, input.email, userId);

  const updated = await prisma.$transaction(async (tx) => {
    const hasUserUpdates =
      input.fullName !== undefined ||
      input.phone !== undefined ||
      input.email !== undefined ||
      input.photoUrl !== undefined ||
      input.preferredLanguage !== undefined;

    if (hasUserUpdates) {
      await tx.users.update({
        where: { id: userId },
        data: {
          ...(input.fullName !== undefined ? { full_name: input.fullName } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.email !== undefined ? { email: input.email } : {}),
          ...(input.photoUrl !== undefined ? { photo_url: input.photoUrl } : {}),
          ...(input.preferredLanguage !== undefined
            ? { preferred_language: input.preferredLanguage }
            : {}),
        },
      });
    }

    const hasStaffUpdates =
      input.jobTitle !== undefined ||
      input.employmentStatus !== undefined ||
      input.hiredOn !== undefined ||
      input.notes !== undefined;

    if (hasStaffUpdates) {
      await tx.staff_profiles.update({
        where: { user_id: userId },
        data: {
          ...(input.jobTitle !== undefined ? { job_title: input.jobTitle } : {}),
          ...(input.employmentStatus !== undefined
            ? { employment_status: input.employmentStatus }
            : {}),
          ...(input.hiredOn !== undefined
            ? {
                hired_on: input.hiredOn
                  ? new Date(`${input.hiredOn}T00:00:00Z`)
                  : null,
              }
            : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
      });
    }

    if (input.trainerProfile) {
      if (existing.trainers) {
        await tx.trainers.update({
          where: { user_id: userId },
          data: {
            ...(input.trainerProfile.specialization !== undefined
              ? { specialization: input.trainerProfile.specialization }
              : {}),
            ...(input.trainerProfile.bio !== undefined
              ? { bio: input.trainerProfile.bio }
              : {}),
            ...(input.trainerProfile.isActive !== undefined
              ? { is_active: input.trainerProfile.isActive }
              : {}),
          },
        });
      } else {
        await tx.trainers.create({
          data: {
            user_id: userId,
            specialization: input.trainerProfile.specialization ?? null,
            bio: input.trainerProfile.bio ?? null,
            is_active: input.trainerProfile.isActive ?? true,
          },
        });
      }
    }

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "staff.updated",
      entityType: "staff_profile",
      entityId: userId.toString(),
      afterData: input,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return tx.users.findUniqueOrThrow({
      where: { id: userId },
      select: USER_SAFE_SELECT,
    });
  });

  return formatUser(updated);
}

export async function assignStaffRole(
  userId: bigint,
  input: AssignStaffRoleInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  assertCanManageTargetRole(actor, input.roleCode);

  const existing = await prisma.staff_profiles.findUnique({
    where: { user_id: userId },
    include: {
      users: { include: { roles: { select: { id: true, code: true } } } },
      trainers: true,
    },
  });

  if (!existing) {
    throw new NotFoundError("Staff member not found");
  }

  assertCanManageTargetRole(actor, existing.users.roles.code);

  if (
    actor.userId === userId &&
    existing.users.roles.code === "owner" &&
    input.roleCode !== "owner"
  ) {
    throw new ForbiddenError("An owner cannot demote their own role");
  }

  const targetRole = await prisma.roles.findUnique({
    where: { code: input.roleCode },
    select: { id: true, code: true },
  });
  if (!targetRole) {
    throw new ValidationError(`Role '${input.roleCode}' does not exist`);
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.users.update({
      where: { id: userId },
      data: { role_id: targetRole.id },
    });

    if (input.roleCode === "trainer" && !existing.trainers) {
      await tx.trainers.create({
        data: { user_id: userId, is_active: true },
      });
    }

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "staff.role_assigned",
      entityType: "user",
      entityId: userId.toString(),
      beforeData: { roleCode: existing.users.roles.code },
      afterData: {
        roleCode: targetRole.code,
        reason: input.reason ?? null,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return tx.users.findUniqueOrThrow({
      where: { id: userId },
      select: USER_SAFE_SELECT,
    });
  });

  return formatUser(updated);
}

export async function updateStaffStatus(
  userId: bigint,
  input: UpdateStaffStatusInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  if (actor.userId === userId && input.status === "disabled") {
    throw new ForbiddenError("You cannot deactivate your own staff account");
  }

  const existing = await prisma.staff_profiles.findUnique({
    where: { user_id: userId },
    include: {
      users: { include: { roles: { select: { code: true } } } },
      trainers: true,
    },
  });

  if (!existing) {
    throw new NotFoundError("Staff member not found");
  }

  assertCanManageTargetRole(actor, existing.users.roles.code);

  const now = new Date();
  const nextEmploymentStatus =
    input.employmentStatus ??
    (input.status === "disabled" ? "terminated" : "active");

  const updated = await prisma.$transaction(async (tx) => {
    await tx.users.update({
      where: { id: userId },
      data: { status: input.status },
    });

    await tx.staff_profiles.update({
      where: { user_id: userId },
      data: { employment_status: nextEmploymentStatus },
    });

    if (existing.trainers) {
      await tx.trainers.update({
        where: { user_id: userId },
        data: { is_active: input.status === "active" },
      });
    }

    let revokedSessions = 0;
    if (input.status === "disabled") {
      const res = await tx.refresh_tokens.updateMany({
        where: { user_id: userId, revoked_at: null },
        data: { revoked_at: now },
      });
      revokedSessions = res.count;
    }

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "staff.status_updated",
      entityType: "staff_profile",
      entityId: userId.toString(),
      beforeData: {
        status: existing.users.status,
        employmentStatus: existing.employment_status,
      },
      afterData: {
        status: input.status,
        employmentStatus: nextEmploymentStatus,
        reason: input.reason ?? null,
        revokedSessions,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return tx.users.findUniqueOrThrow({
      where: { id: userId },
      select: USER_SAFE_SELECT,
    });
  });

  return formatUser(updated);
}

// =====================================================================
// ROLES & PERMISSIONS
// =====================================================================

export async function listRolesWithPermissions() {
  const roles = await prisma.roles.findMany({
    orderBy: { id: "asc" },
    include: {
      role_permissions: {
        include: { permissions: true },
        orderBy: { permission_id: "asc" },
      },
      _count: {
        select: { users: true },
      },
    },
  });

  return roles.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    userCount: r._count.users,
    permissions: r.role_permissions.map((rp) => ({
      id: rp.permissions.id,
      code: rp.permissions.code,
      description: rp.permissions.description,
    })),
  }));
}

export async function listAllPermissions() {
  return prisma.permissions.findMany({
    orderBy: { id: "asc" },
    select: {
      id: true,
      code: true,
      description: true,
    },
  });
}

export async function updateRolePermissions(
  roleId: number,
  input: UpdateRolePermissionsInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  if (actor.role !== "owner") {
    throw new ForbiddenError("Only an owner can modify role permissions");
  }

  const role = await prisma.roles.findUnique({
    where: { id: roleId },
    include: {
      role_permissions: { include: { permissions: true } },
    },
  });

  if (!role) {
    throw new NotFoundError("Role not found");
  }

  if (role.code === "member" && input.permissionCodes.length > 0) {
    throw new ValidationError(
      "The member role cannot be granted staff permissions"
    );
  }

  const uniqueCodes = Array.from(new Set(input.permissionCodes));
  if (role.code === "owner" && !uniqueCodes.includes("staff.manage")) {
    throw new ValidationError(
      "The owner role must retain the 'staff.manage' permission"
    );
  }

  const permissions = await prisma.permissions.findMany({
    where: { code: { in: uniqueCodes } },
    select: { id: true, code: true },
  });

  if (permissions.length !== uniqueCodes.length) {
    const found = new Set(permissions.map((p) => p.code));
    const unknown = uniqueCodes.filter((c) => !found.has(c));
    throw new ValidationError("Unknown permission code(s)", { unknown });
  }

  await prisma.$transaction(async (tx) => {
    await tx.role_permissions.deleteMany({
      where: { role_id: roleId },
    });

    if (permissions.length > 0) {
      await tx.role_permissions.createMany({
        data: permissions.map((p) => ({
          role_id: roleId,
          permission_id: p.id,
        })),
      });
    }

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "role.permissions_updated",
      entityType: "role",
      entityId: String(roleId),
      beforeData: {
        roleCode: role.code,
        permissions: role.role_permissions.map((rp) => rp.permissions.code),
      },
      afterData: {
        roleCode: role.code,
        permissions: uniqueCodes,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  });

  const updated = await prisma.roles.findUniqueOrThrow({
    where: { id: roleId },
    include: {
      role_permissions: {
        include: { permissions: true },
        orderBy: { permission_id: "asc" },
      },
    },
  });

  return {
    id: updated.id,
    code: updated.code,
    name: updated.name,
    permissions: updated.role_permissions.map((rp) => ({
      id: rp.permissions.id,
      code: rp.permissions.code,
      description: rp.permissions.description,
    })),
  };
}
