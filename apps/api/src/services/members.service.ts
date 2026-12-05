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
import { requestAuthCode } from "@/services/auth.service";
import { formatDateOnly, getGymTodayDate } from "@/lib/utils/date";
import { fromCents, toCents } from "@/lib/utils/money";
import {
  CreateMemberInput,
  CreateMemberNoteInput,
  DeactivateMemberInput,
  ListMembersQuery,
  UpdateMemberInput,
  UpdateMemberStatusInput,
} from "@/validators/members";

const MEMBER_SELECT = {
  id: true,
  user_id: true,
  membership_code: true,
  gender: true,
  date_of_birth: true,
  address: true,
  emergency_contact_name: true,
  emergency_contact_phone: true,
  registered_on: true,
  manual_status: true,
  manual_status_reason: true,
  manual_status_changed_at: true,
  created_at: true,
  updated_at: true,
  users_members_user_idTousers: {
    select: {
      id: true,
      full_name: true,
      phone: true,
      email: true,
      photo_url: true,
      preferred_language: true,
      status: true,
      activated_at: true,
      last_login_at: true,
    },
  },
} satisfies Prisma.membersSelect;

type SelectedMember = Prisma.membersGetPayload<{ select: typeof MEMBER_SELECT }>;

function formatMember(
  m: SelectedMember,
  computedStatus?: {
    status: string | null;
    current_membership_id: bigint | null;
    membership_end_date: Date | null;
    never_had_membership: boolean | null;
  }
) {
  return {
    id: m.id.toString(),
    userId: m.user_id.toString(),
    membershipCode: m.membership_code,
    fullName: m.users_members_user_idTousers.full_name,
    phone: m.users_members_user_idTousers.phone,
    email: m.users_members_user_idTousers.email,
    photoUrl: m.users_members_user_idTousers.photo_url,
    preferredLanguage: m.users_members_user_idTousers.preferred_language,
    accountStatus: m.users_members_user_idTousers.status,
    activatedAt: m.users_members_user_idTousers.activated_at,
    lastLoginAt: m.users_members_user_idTousers.last_login_at,
    gender: m.gender,
    dateOfBirth: m.date_of_birth,
    address: m.address,
    emergencyContactName: m.emergency_contact_name,
    emergencyContactPhone: m.emergency_contact_phone,
    registeredOn: m.registered_on,
    manualStatus: m.manual_status,
    manualStatusReason: m.manual_status_reason,
    manualStatusChangedAt: m.manual_status_changed_at,
    computedStatus: computedStatus?.status ?? null,
    currentMembershipId: computedStatus?.current_membership_id?.toString() ?? null,
    membershipEndDate: computedStatus?.membership_end_date ?? null,
    neverHadMembership: computedStatus?.never_had_membership ?? null,
    createdAt: m.created_at,
    updatedAt: m.updated_at,
  };
}

function validatePastDate(dateStr?: string | null, label = "Date of birth") {
  if (!dateStr) return null;
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed >= new Date()) {
    throw new ValidationError(`${label} must be in the past`);
  }
  return parsed;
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

  const assignment = await prisma.member_trainer_assignments.findFirst({
    where: {
      member_id: memberId,
      trainer_id: trainer.id,
      OR: [{ end_date: null }, { end_date: { gte: new Date() } }],
    },
    select: { id: true },
  });

  if (!assignment) {
    throw new ForbiddenError(
      "Trainers can only access members currently assigned to them"
    );
  }
}

async function fetchStatusMap(memberIds: bigint[]) {
  if (memberIds.length === 0) return new Map();
  const rows = await prisma.v_member_status.findMany({
    where: { member_id: { in: memberIds } },
  });
  return new Map(
    rows
      .filter((r) => r.member_id !== null)
      .map((r) => [r.member_id!.toString(), r])
  );
}

export async function listMembers(query: ListMembersQuery, actor: AuthContext) {
  const where: Prisma.membersWhereInput = {};

  if (actor.role === "trainer") {
    const trainer = await prisma.trainers.findUnique({
      where: { user_id: actor.userId },
      select: { id: true },
    });
    if (!trainer) {
      return { items: [], total: 0, page: query.page, limit: query.limit };
    }
    where.member_trainer_assignments = {
      some: {
        trainer_id: trainer.id,
        OR: [{ end_date: null }, { end_date: { gte: new Date() } }],
      },
    };
  }

  if (query.search) {
    const term = query.search.trim();
    where.OR = [
      { membership_code: { contains: term, mode: "insensitive" } },
      {
        users_members_user_idTousers: {
          full_name: { contains: term, mode: "insensitive" },
        },
      },
      {
        users_members_user_idTousers: {
          phone: { contains: term },
        },
      },
      {
        users_members_user_idTousers: {
          email: { contains: term, mode: "insensitive" },
        },
      },
    ];
  }

  if (query.manualStatus) {
    where.manual_status = query.manualStatus;
  }

  if (query.gender) {
    where.gender = query.gender;
  }

  if (query.accountStatus) {
    where.users_members_user_idTousers = {
      status: query.accountStatus,
    };
  }

  if (query.status) {
    const statusRows = await prisma.v_member_status.findMany({
      where: { status: query.status },
      select: { member_id: true },
    });
    const ids = statusRows
      .map((r) => r.member_id)
      .filter((id): id is bigint => id !== null);
    where.id = { in: ids };
  }

  const orderByMap: Record<
    ListMembersQuery["sortBy"],
    Prisma.membersOrderByWithRelationInput
  > = {
    createdAt: { created_at: query.sortOrder },
    registeredOn: { registered_on: query.sortOrder },
    membershipCode: { membership_code: query.sortOrder },
    fullName: { users_members_user_idTousers: { full_name: query.sortOrder } },
  };

  const skip = (query.page - 1) * query.limit;

  const total = await prisma.members.count({ where });
  const rows = await prisma.members.findMany({
    where,
    orderBy: orderByMap[query.sortBy],
    skip,
    take: query.limit,
    select: MEMBER_SELECT,
  });

  const statusMap = await fetchStatusMap(rows.map((r) => r.id));

  return {
    items: rows.map((r) => formatMember(r, statusMap.get(r.id.toString()))),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function registerMemberByStaff(
  input: CreateMemberInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const dob = validatePastDate(input.dateOfBirth, "Date of birth");
  await ensureUniquePhoneAndEmail(input.phone, input.email);

  const memberRole = await prisma.roles.findUnique({
    where: { code: "member" },
    select: { id: true },
  });
  if (!memberRole) {
    throw new Error("Role 'member' is missing in database");
  }

  const passwordHash = input.password
    ? await hashPassword(input.password)
    : null;
  const now = new Date();

  const createdMember = await prisma.$transaction(async (tx) => {
    const user = await tx.users.create({
      data: {
        role_id: memberRole.id,
        full_name: input.fullName,
        phone: input.phone,
        email: input.email ?? null,
        preferred_language: input.preferredLanguage,
        password_hash: passwordHash,
        status: "active",
        activated_at: passwordHash ? now : null,
      },
    });

    const member = await tx.members.create({
      data: {
        user_id: user.id,
        gender: input.gender ?? null,
        date_of_birth: dob,
        address: input.address ?? null,
        emergency_contact_name: input.emergencyContactName ?? null,
        emergency_contact_phone: input.emergencyContactPhone ?? null,
        ...(input.registeredOn
          ? { registered_on: new Date(`${input.registeredOn}T00:00:00Z`) }
          : {}),
        created_by: actor.userId,
      },
      select: MEMBER_SELECT,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "member.created",
      entityType: "member",
      entityId: member.id.toString(),
      afterData: {
        userId: user.id.toString(),
        membershipCode: member.membership_code,
        phone: user.phone,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return member;
  });

  const statusMap = await fetchStatusMap([createdMember.id]);
  return formatMember(createdMember, statusMap.get(createdMember.id.toString()));
}

export async function getMemberById(memberId: bigint, actor: AuthContext) {
  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: MEMBER_SELECT,
  });

  if (!member) {
    throw new NotFoundError("Member not found");
  }

  const isSelf = member.user_id === actor.userId;
  if (!isSelf) {
    if (!actor.permissions.has("members.read")) {
      throw new ForbiddenError("You do not have permission to view this member");
    }
    await assertTrainerCanAccessMember(memberId, actor);
  }

  const statusRow = await prisma.v_member_status.findFirst({
    where: { member_id: memberId },
  });
  const attendanceStats = await prisma.v_member_attendance_stats.findFirst({
    where: { member_id: memberId },
  });
  const currentTrainer = await prisma.v_current_trainer.findFirst({
    where: { member_id: memberId },
  });

  return {
    ...formatMember(member, statusRow ?? undefined),
    attendanceStats: attendanceStats
      ? {
          totalVisits: attendanceStats.total_visits ?? 0,
          visitsThisWeek: attendanceStats.visits_this_week ?? 0,
          visitsThisMonth: attendanceStats.visits_this_month ?? 0,
          lastVisit: attendanceStats.last_visit,
          avgVisitsPerWeek: attendanceStats.avg_visits_per_week,
        }
      : null,
    currentTrainer: currentTrainer?.trainer_id
      ? {
          trainerId: currentTrainer.trainer_id.toString(),
          since: currentTrainer.since,
        }
      : null,
  };
}

export async function getOwnMemberProfile(actor: AuthContext) {
  const member = await prisma.members.findUnique({
    where: { user_id: actor.userId },
    select: { id: true },
  });

  if (!member) {
    throw new NotFoundError("Member profile not found for this account");
  }

  return getMemberById(member.id, actor);
}

export async function updateMember(
  memberId: bigint,
  input: UpdateMemberInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const existing = await prisma.members.findUnique({
    where: { id: memberId },
    include: { users_members_user_idTousers: true },
  });

  if (!existing) {
    throw new NotFoundError("Member not found");
  }

  const dob =
    input.dateOfBirth !== undefined
      ? validatePastDate(input.dateOfBirth, "Date of birth")
      : undefined;

  await ensureUniquePhoneAndEmail(input.phone, input.email, existing.user_id);

  const updated = await prisma.$transaction(async (tx) => {
    const hasUserUpdates =
      input.fullName !== undefined ||
      input.phone !== undefined ||
      input.email !== undefined ||
      input.photoUrl !== undefined ||
      input.preferredLanguage !== undefined;

    if (hasUserUpdates) {
      await tx.users.update({
        where: { id: existing.user_id },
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

    const member = await tx.members.update({
      where: { id: memberId },
      data: {
        ...(input.gender !== undefined ? { gender: input.gender } : {}),
        ...(dob !== undefined ? { date_of_birth: dob } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.emergencyContactName !== undefined
          ? { emergency_contact_name: input.emergencyContactName }
          : {}),
        ...(input.emergencyContactPhone !== undefined
          ? { emergency_contact_phone: input.emergencyContactPhone }
          : {}),
      },
      select: MEMBER_SELECT,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "member.updated",
      entityType: "member",
      entityId: memberId.toString(),
      beforeData: {
        fullName: existing.users_members_user_idTousers.full_name,
        phone: existing.users_members_user_idTousers.phone,
        email: existing.users_members_user_idTousers.email,
        address: existing.address,
      },
      afterData: input,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return member;
  });

  const statusMap = await fetchStatusMap([memberId]);
  return formatMember(updated, statusMap.get(memberId.toString()));
}

export async function updateMemberStatus(
  memberId: bigint,
  input: UpdateMemberStatusInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const existing = await prisma.members.findUnique({
    where: { id: memberId },
    include: { users_members_user_idTousers: { select: { status: true } } },
  });

  if (!existing) {
    throw new NotFoundError("Member not found");
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    if (input.accountStatus !== undefined) {
      await tx.users.update({
        where: { id: existing.user_id },
        data: { status: input.accountStatus },
      });

      if (input.accountStatus === "disabled") {
        await tx.refresh_tokens.updateMany({
          where: { user_id: existing.user_id, revoked_at: null },
          data: { revoked_at: now },
        });
      }
    }

    const member = await tx.members.update({
      where: { id: memberId },
      data: {
        manual_status: input.manualStatus,
        manual_status_reason:
          input.manualStatus === "none" ? null : (input.reason ?? null),
        manual_status_changed_at: now,
        manual_status_changed_by: actor.userId,
      },
      select: MEMBER_SELECT,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "member.status_updated",
      entityType: "member",
      entityId: memberId.toString(),
      beforeData: {
        manualStatus: existing.manual_status,
        accountStatus: existing.users_members_user_idTousers.status,
      },
      afterData: {
        manualStatus: input.manualStatus,
        reason: input.reason ?? null,
        accountStatus:
          input.accountStatus ?? existing.users_members_user_idTousers.status,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return member;
  });

  const statusMap = await fetchStatusMap([memberId]);
  return formatMember(updated, statusMap.get(memberId.toString()));
}

export async function activateMember(
  memberId: bigint,
  actor: AuthContext,
  meta: ClientMetadata
) {
  return updateMemberStatus(
    memberId,
    { manualStatus: "none", accountStatus: "active" },
    actor,
    meta
  );
}

export async function deactivateMember(
  memberId: bigint,
  input: DeactivateMemberInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  return updateMemberStatus(
    memberId,
    {
      manualStatus: "inactive",
      reason: input.reason,
      accountStatus: "disabled",
    },
    actor,
    meta
  );
}

export async function getMemberHistory(memberId: bigint, actor: AuthContext) {
  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: { id: true, user_id: true, membership_code: true },
  });

  if (!member) {
    throw new NotFoundError("Member not found");
  }

  const isSelf = member.user_id === actor.userId;
  if (!isSelf) {
    if (!actor.permissions.has("members.read")) {
      throw new ForbiddenError(
        "You do not have permission to view this member's history"
      );
    }
    await assertTrainerCanAccessMember(memberId, actor);
  }

  const memberships = await prisma.memberships.findMany({
    where: { member_id: memberId },
    orderBy: { start_date: "desc" },
    take: 25,
    select: {
      id: true,
      plan_id: true,
      plan_name: true,
      duration_days: true,
      price_charged: true,
      start_date: true,
      end_date: true,
      cancelled_at: true,
      cancel_reason: true,
      created_at: true,
    },
  });

  const trainerAssignments = await prisma.member_trainer_assignments.findMany({
    where: { member_id: memberId },
    orderBy: { start_date: "desc" },
    take: 25,
    select: {
      id: true,
      trainer_id: true,
      start_date: true,
      end_date: true,
      reason: true,
      trainers: {
        select: {
          staff_profiles: {
            select: {
              users: { select: { full_name: true } },
            },
          },
        },
      },
    },
  });

  const recentAttendance = await prisma.attendance.findMany({
    where: { member_id: memberId },
    orderBy: { checked_in_at: "desc" },
    take: 20,
    select: {
      id: true,
      local_date: true,
      checked_in_at: true,
      checked_out_at: true,
      check_in_method: true,
      auto_closed: true,
    },
  });

  return {
    memberId: member.id.toString(),
    membershipCode: member.membership_code,
    memberships,
    trainerAssignments: trainerAssignments.map((a) => ({
      id: a.id.toString(),
      trainerId: a.trainer_id.toString(),
      trainerName: a.trainers.staff_profiles.users.full_name,
      startDate: a.start_date,
      endDate: a.end_date,
      reason: a.reason,
    })),
    recentAttendance,
  };
}

export async function listMemberNotes(memberId: bigint, actor: AuthContext) {
  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: { id: true, user_id: true },
  });

  if (!member) {
    throw new NotFoundError("Member not found");
  }

  const isSelf = member.user_id === actor.userId;
  const canReadPrivate = actor.permissions.has("members.private_notes");

  if (!isSelf && !actor.permissions.has("members.read") && !canReadPrivate) {
    throw new ForbiddenError("You do not have permission to view member notes");
  }

  if (!isSelf && actor.role === "trainer") {
    await assertTrainerCanAccessMember(memberId, actor);
  }

  const notes = await prisma.member_notes.findMany({
    where: {
      member_id: memberId,
      ...(!canReadPrivate || isSelf ? { is_private: false } : {}),
    },
    orderBy: { created_at: "desc" },
    select: {
      id: true,
      body: true,
      is_private: true,
      created_at: true,
      users: {
        select: { id: true, full_name: true },
      },
    },
  });

  return notes.map((n) => ({
    id: n.id.toString(),
    body: n.body,
    isPrivate: n.is_private,
    createdAt: n.created_at,
    author: {
      id: n.users.id.toString(),
      fullName: n.users.full_name,
    },
  }));
}

export async function createMemberNote(
  memberId: bigint,
  input: CreateMemberNoteInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  if (input.isPrivate && !actor.permissions.has("members.private_notes")) {
    throw new ForbiddenError(
      "You do not have permission to create private member notes"
    );
  }

  if (
    !input.isPrivate &&
    !actor.permissions.has("members.write") &&
    !actor.permissions.has("members.private_notes")
  ) {
    throw new ForbiddenError("You do not have permission to add member notes");
  }

  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: { id: true },
  });

  if (!member) {
    throw new NotFoundError("Member not found");
  }

  if (actor.role === "trainer") {
    await assertTrainerCanAccessMember(memberId, actor);
  }

  const note = await prisma.$transaction(async (tx) => {
    const created = await tx.member_notes.create({
      data: {
        member_id: memberId,
        author_id: actor.userId,
        body: input.body,
        is_private: input.isPrivate,
      },
      select: {
        id: true,
        body: true,
        is_private: true,
        created_at: true,
        users: { select: { id: true, full_name: true } },
      },
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "member.note_created",
      entityType: "member_note",
      entityId: created.id.toString(),
      afterData: { memberId: memberId.toString(), isPrivate: input.isPrivate },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return created;
  });

  return {
    id: note.id.toString(),
    body: note.body,
    isPrivate: note.is_private,
    createdAt: note.created_at,
    author: {
      id: note.users.id.toString(),
      fullName: note.users.full_name,
    },
  };
}

export async function resendMemberActivationCode(
  memberId: bigint,
  actor: AuthContext,
  meta: ClientMetadata
): Promise<void> {
  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: {
      id: true,
      users_members_user_idTousers: {
        select: {
          id: true,
          phone: true,
          status: true,
          activated_at: true,
        },
      },
    },
  });

  if (!member) {
    throw new NotFoundError("Member not found");
  }

  const user = member.users_members_user_idTousers;
  if (user.status !== "active") {
    throw new ForbiddenError("Member account is disabled");
  }

  if (user.activated_at !== null) {
    throw new ConflictError("Member account is already activated");
  }

  await requestAuthCode(
    { identifier: user.phone, channel: "sms" },
    "activation",
    meta
  );

  await recordAuditLog(prisma, {
    actorId: actor.userId,
    action: "member.activation_code_resent",
    entityType: "member",
    entityId: memberId.toString(),
    afterData: { targetUserId: user.id.toString() },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });
}

function computeBalanceMembershipStatus(
  ms: {
    cancelled_at: Date | null;
    start_date: Date;
    end_date: Date;
    membership_freezes: Array<{ freeze_start: Date; freeze_end: Date | null }>;
  },
  gymToday: Date
): "cancelled" | "frozen" | "upcoming" | "active" | "expired" {
  if (ms.cancelled_at) return "cancelled";

  const isFrozen = ms.membership_freezes.some((f) => {
    const startOk = f.freeze_start <= gymToday;
    const endOk = f.freeze_end === null || f.freeze_end >= gymToday;
    return startOk && endOk;
  });
  if (isFrozen) return "frozen";

  if (ms.start_date > gymToday) return "upcoming";
  if (ms.end_date < gymToday) return "expired";
  return "active";
}

export async function getMemberBalance(memberId: bigint) {
  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: { id: true },
  });

  if (!member) {
    throw new NotFoundError("Member not found");
  }

  const [memberships, balanceRows] = await Promise.all([
    prisma.memberships.findMany({
      where: { member_id: memberId, cancelled_at: null },
      orderBy: { start_date: "desc" },
      include: {
        membership_freezes: {
          orderBy: { freeze_start: "desc" },
          select: { freeze_start: true, freeze_end: true },
        },
      },
    }),
    prisma.v_membership_balance.findMany({
      where: { member_id: memberId },
    }),
  ]);

  const balanceMap = new Map(
    balanceRows
      .filter((b) => b.membership_id !== null)
      .map((b) => [b.membership_id!.toString(), b])
  );

  const gymToday = getGymTodayDate();
  let totalOutstandingCents = BigInt(0);
  let totalAwaitingCents = BigInt(0);

  const items = memberships.map((ms) => {
    const bal = balanceMap.get(ms.id.toString());
    const priceCents = toCents(bal?.price_charged ?? ms.price_charged);
    const prepaidCents = toCents(bal?.prepaid_amount ?? ms.prepaid_amount);
    const collectedCents = toCents(bal?.collected ?? 0);
    const awaitingCents = toCents(bal?.awaiting_verification ?? 0);
    const outstandingCents = toCents(bal?.outstanding ?? 0);
    const notYetPaidCents = toCents(bal?.not_yet_paid ?? 0);
    const overpaidCents = toCents(bal?.overpaid ?? 0);

    totalOutstandingCents += outstandingCents;
    totalAwaitingCents += awaitingCents;

    const daysLeft = Math.floor(
      (ms.end_date.getTime() - gymToday.getTime()) / (1000 * 60 * 60 * 24)
    );

    return {
      id: ms.id.toString(),
      member_id: ms.member_id.toString(),
      plan_id: ms.plan_id.toString(),
      plan_name: ms.plan_name,
      duration_days: ms.duration_days,
      price_charged: fromCents(priceCents),
      prepaid_amount: fromCents(prepaidCents),
      start_date: formatDateOnly(ms.start_date),
      end_date: formatDateOnly(ms.end_date),
      status: computeBalanceMembershipStatus(ms, gymToday),
      days_left: daysLeft,
      renewed_from_id: ms.renewed_from_id?.toString() ?? null,
      cancelled_at: ms.cancelled_at,
      cancel_reason: ms.cancel_reason,
      balance: {
        price_charged: fromCents(priceCents),
        prepaid_amount: fromCents(prepaidCents),
        collected: fromCents(collectedCents),
        awaiting_verification: fromCents(awaitingCents),
        outstanding: fromCents(outstandingCents),
        not_yet_paid: fromCents(notYetPaidCents),
        overpaid: fromCents(overpaidCents),
      },
    };
  });

  return {
    memberships: items,
    total_outstanding: fromCents(totalOutstandingCents),
    total_awaiting_verification: fromCents(totalAwaitingCents),
  };
}
