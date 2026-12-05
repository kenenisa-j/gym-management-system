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
import { recordAuditLog } from "@/lib/audit/audit-log";
import {
  addDaysToDate,
  formatDateOnly,
  getGymTodayDate,
  parseDateOnly,
} from "@/lib/utils/date";
import { parseBigIntId } from "@/validators/users-staff";
import {
  AssignTrainerInput,
  CreateTrainerInput,
  EndAssignmentInput,
  ListAssignmentsQuery,
  ListTrainersQuery,
  ReassignTrainerInput,
  UpdateTrainerInput,
} from "@/validators/trainers";

const TRAINER_INCLUDE = {
  staff_profiles: {
    select: {
      job_title: true,
      employment_status: true,
      hired_on: true,
      users: {
        select: {
          id: true,
          full_name: true,
          phone: true,
          email: true,
          photo_url: true,
          status: true,
          created_at: true,
        },
      },
    },
  },
} satisfies Prisma.trainersInclude;

type TrainerWithProfile = Prisma.trainersGetPayload<{
  include: typeof TRAINER_INCLUDE;
}>;

function formatTrainer(t: TrainerWithProfile, activeMembersCount?: number) {
  return {
    id: t.id.toString(),
    userId: t.user_id.toString(),
    fullName: t.staff_profiles.users.full_name,
    phone: t.staff_profiles.users.phone,
    email: t.staff_profiles.users.email,
    photoUrl: t.staff_profiles.users.photo_url,
    accountStatus: t.staff_profiles.users.status,
    jobTitle: t.staff_profiles.job_title,
    employmentStatus: t.staff_profiles.employment_status,
    hiredOn: t.staff_profiles.hired_on,
    specialization: t.specialization,
    bio: t.bio,
    isActive: t.is_active,
    ...(activeMembersCount !== undefined ? { activeMembersCount } : {}),
  };
}

function handleAssignmentOverlapError(error: unknown): never {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes("trainer_assignment_no_overlap")) {
    throw new ConflictError(
      "Trainer assignment dates overlap with an existing assignment for this member"
    );
  }
  throw error;
}

export async function listTrainers(
  query: ListTrainersQuery,
  actor: AuthContext
) {
  const canManage = actor.permissions.has("trainers.manage");
  const where: Prisma.trainersWhereInput = {};

  if (!canManage) {
    where.is_active = true;
    where.staff_profiles = {
      employment_status: "active",
      users: { status: "active" },
    };
  } else if (query.isActive !== undefined) {
    where.is_active = query.isActive;
  }

  if (query.specialization) {
    where.specialization = {
      contains: query.specialization.trim(),
      mode: "insensitive",
    };
  }

  if (query.search) {
    const term = query.search.trim();
    where.OR = [
      { specialization: { contains: term, mode: "insensitive" } },
      {
        staff_profiles: {
          users: { full_name: { contains: term, mode: "insensitive" } },
        },
      },
      {
        staff_profiles: {
          users: { phone: { contains: term } },
        },
      },
    ];
  }

  const orderByMap: Record<
    ListTrainersQuery["sortBy"],
    Prisma.trainersOrderByWithRelationInput
  > = {
    fullName: { staff_profiles: { users: { full_name: query.sortOrder } } },
    createdAt: { staff_profiles: { users: { created_at: query.sortOrder } } },
  };

  const skip = (query.page - 1) * query.limit;
  const total = await prisma.trainers.count({ where });
  const rows = await prisma.trainers.findMany({
    where,
    orderBy: orderByMap[query.sortBy],
    skip,
    take: query.limit,
    include: TRAINER_INCLUDE,
  });

  const gymToday = getGymTodayDate();
  const trainerIds = rows.map((r) => r.id);
  const activeCounts =
    trainerIds.length > 0
      ? await prisma.member_trainer_assignments.groupBy({
          by: ["trainer_id"],
          where: {
            trainer_id: { in: trainerIds },
            start_date: { lte: gymToday },
            OR: [{ end_date: null }, { end_date: { gte: gymToday } }],
          },
          _count: { _all: true },
        })
      : [];

  const countMap = new Map(
    activeCounts.map((c) => [c.trainer_id.toString(), c._count._all])
  );

  return {
    items: rows.map((t) =>
      formatTrainer(t, countMap.get(t.id.toString()) ?? 0)
    ),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function getTrainerById(trainerId: bigint, actor: AuthContext) {
  const trainer = await prisma.trainers.findUnique({
    where: { id: trainerId },
    include: TRAINER_INCLUDE,
  });
  if (!trainer) {
    throw new NotFoundError("Trainer not found");
  }

  if (!trainer.is_active && !actor.permissions.has("trainers.manage")) {
    throw new NotFoundError("Trainer not found");
  }

  const gymToday = getGymTodayDate();
  const activeCount = await prisma.member_trainer_assignments.count({
    where: {
      trainer_id: trainerId,
      start_date: { lte: gymToday },
      OR: [{ end_date: null }, { end_date: { gte: gymToday } }],
    },
  });

  return formatTrainer(trainer, activeCount);
}

export async function createTrainerProfile(
  input: CreateTrainerInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const userId = parseBigIntId(input.userId, "user ID");

  const staff = await prisma.staff_profiles.findUnique({
    where: { user_id: userId },
    include: { trainers: true },
  });
  if (!staff) {
    throw new NotFoundError(
      "Staff profile not found. User must be a staff member first."
    );
  }
  if (staff.trainers) {
    throw new ConflictError("Trainer profile already exists for this staff user");
  }

  const created = await prisma.$transaction(async (tx) => {
    const trainer = await tx.trainers.create({
      data: {
        user_id: userId,
        specialization: input.specialization ?? null,
        bio: input.bio ?? null,
        is_active: input.isActive,
      },
      include: TRAINER_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "trainer.created",
      entityType: "trainer",
      entityId: trainer.id.toString(),
      afterData: {
        userId: userId.toString(),
        specialization: trainer.specialization,
        isActive: trainer.is_active,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return trainer;
  });

  return formatTrainer(created, 0);
}

export async function updateTrainerProfile(
  trainerId: bigint,
  input: UpdateTrainerInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const existing = await prisma.trainers.findUnique({
    where: { id: trainerId },
  });
  if (!existing) {
    throw new NotFoundError("Trainer not found");
  }

  const isSelf = existing.user_id === actor.userId;
  const canManage = actor.permissions.has("trainers.manage");

  if (!canManage && !isSelf) {
    throw new ForbiddenError(
      "You do not have permission to update this trainer profile"
    );
  }
  if (input.isActive !== undefined && !canManage) {
    throw new ForbiddenError(
      "Only authorized staff can activate or deactivate a trainer"
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const trainer = await tx.trainers.update({
      where: { id: trainerId },
      data: {
        ...(input.specialization !== undefined
          ? { specialization: input.specialization }
          : {}),
        ...(input.bio !== undefined ? { bio: input.bio } : {}),
        ...(input.isActive !== undefined ? { is_active: input.isActive } : {}),
      },
      include: TRAINER_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "trainer.updated",
      entityType: "trainer",
      entityId: trainerId.toString(),
      beforeData: {
        specialization: existing.specialization,
        isActive: existing.is_active,
      },
      afterData: input,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return trainer;
  });

  return formatTrainer(updated);
}

export async function setTrainerActiveStatus(
  trainerId: bigint,
  isActive: boolean,
  actor: AuthContext,
  meta: ClientMetadata
) {
  return updateTrainerProfile(trainerId, { isActive }, actor, meta);
}

export async function listTrainerMembers(
  trainerId: bigint,
  actor: AuthContext
) {
  const trainer = await prisma.trainers.findUnique({
    where: { id: trainerId },
    select: { id: true, user_id: true },
  });
  if (!trainer) {
    throw new NotFoundError("Trainer not found");
  }

  const isSelf = trainer.user_id === actor.userId;
  if (!isSelf && !actor.permissions.has("trainers.manage")) {
    throw new ForbiddenError(
      "You do not have permission to view this trainer's assigned members"
    );
  }

  const gymToday = getGymTodayDate();
  const assignments = await prisma.member_trainer_assignments.findMany({
    where: {
      trainer_id: trainerId,
      start_date: { lte: gymToday },
      OR: [{ end_date: null }, { end_date: { gte: gymToday } }],
    },
    orderBy: { start_date: "desc" },
    include: {
      members: {
        select: {
          id: true,
          membership_code: true,
          manual_status: true,
          users_members_user_idTousers: {
            select: { full_name: true, phone: true, photo_url: true },
          },
        },
      },
    },
  });

  return assignments.map((a) => ({
    assignmentId: a.id.toString(),
    memberId: a.member_id.toString(),
    membershipCode: a.members.membership_code,
    fullName: a.members.users_members_user_idTousers.full_name,
    phone: a.members.users_members_user_idTousers.phone,
    photoUrl: a.members.users_members_user_idTousers.photo_url,
    manualStatus: a.members.manual_status,
    startDate: a.start_date,
    endDate: a.end_date,
    reason: a.reason,
  }));
}

export async function getTrainerStats(trainerId: bigint, actor: AuthContext) {
  const trainer = await prisma.trainers.findUnique({
    where: { id: trainerId },
    select: { id: true, user_id: true },
  });
  if (!trainer) {
    throw new NotFoundError("Trainer not found");
  }

  const isSelf = trainer.user_id === actor.userId;
  if (!isSelf && !actor.permissions.has("trainers.manage")) {
    throw new ForbiddenError(
      "You do not have permission to view this trainer's stats"
    );
  }

  const gymToday = getGymTodayDate();
  const activeMembers = await prisma.member_trainer_assignments.count({
    where: {
      trainer_id: trainerId,
      start_date: { lte: gymToday },
      OR: [{ end_date: null }, { end_date: { gte: gymToday } }],
    },
  });
  const totalAssignments = await prisma.member_trainer_assignments.count({
    where: { trainer_id: trainerId },
  });
  const activeWorkoutPlans = await prisma.workout_plans.count({
    where: { trainer_id: trainerId, is_active: true },
  });
  const totalAssessments = await prisma.fitness_assessments.count({
    where: { trainer_id: trainerId },
  });

  return {
    trainerId: trainerId.toString(),
    activeMembers,
    totalAssignments,
    activeWorkoutPlans,
    totalAssessments,
  };
}

export async function assignMemberToTrainer(
  input: AssignTrainerInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const memberId = parseBigIntId(input.memberId, "member ID");
  const trainerId = parseBigIntId(input.trainerId, "trainer ID");

  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: { id: true },
  });
  if (!member) {
    throw new NotFoundError("Member not found");
  }

  const trainer = await prisma.trainers.findUnique({
    where: { id: trainerId },
    include: {
      staff_profiles: {
        select: {
          employment_status: true,
          users: { select: { status: true } },
        },
      },
    },
  });
  if (!trainer) {
    throw new NotFoundError("Trainer not found");
  }
  if (
    !trainer.is_active ||
    trainer.staff_profiles.employment_status !== "active" ||
    trainer.staff_profiles.users.status !== "active"
  ) {
    throw new ValidationError(
      "Inactive or disabled trainer cannot receive new member assignments"
    );
  }

  const gymToday = getGymTodayDate();
  const startDate = input.startDate ? parseDateOnly(input.startDate) : gymToday;
  const endDate = input.endDate ? parseDateOnly(input.endDate) : null;

  try {
    const created = await prisma.$transaction(async (tx) => {
      const assignment = await tx.member_trainer_assignments.create({
        data: {
          member_id: memberId,
          trainer_id: trainerId,
          start_date: startDate,
          end_date: endDate,
          reason: input.reason ?? null,
          assigned_by: actor.userId,
        },
      });

      await recordAuditLog(tx, {
        actorId: actor.userId,
        action: "trainer.member_assigned",
        entityType: "member_trainer_assignment",
        entityId: assignment.id.toString(),
        afterData: {
          memberId: memberId.toString(),
          trainerId: trainerId.toString(),
          startDate: formatDateOnly(startDate),
          endDate: endDate ? formatDateOnly(endDate) : null,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return assignment;
    });

    return {
      id: created.id.toString(),
      memberId: created.member_id.toString(),
      trainerId: created.trainer_id.toString(),
      startDate: created.start_date,
      endDate: created.end_date,
      reason: created.reason,
      createdAt: created.created_at,
    };
  } catch (error) {
    handleAssignmentOverlapError(error);
  }
}

export async function reassignMemberTrainer(
  input: ReassignTrainerInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const memberId = parseBigIntId(input.memberId, "member ID");
  const newTrainerId = parseBigIntId(input.newTrainerId, "newTrainerId");

  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: { id: true },
  });
  if (!member) {
    throw new NotFoundError("Member not found");
  }

  const newTrainer = await prisma.trainers.findUnique({
    where: { id: newTrainerId },
    include: {
      staff_profiles: {
        select: {
          employment_status: true,
          users: { select: { status: true } },
        },
      },
    },
  });
  if (!newTrainer) {
    throw new NotFoundError("New trainer not found");
  }
  if (
    !newTrainer.is_active ||
    newTrainer.staff_profiles.employment_status !== "active" ||
    newTrainer.staff_profiles.users.status !== "active"
  ) {
    throw new ValidationError(
      "Inactive or disabled trainer cannot receive new member assignments"
    );
  }

  const gymToday = getGymTodayDate();
  const requestedStart = input.startDate
    ? parseDateOnly(input.startDate)
    : gymToday;

  try {
    const created = await prisma.$transaction(async (tx) => {
      const current = await tx.member_trainer_assignments.findFirst({
        where: {
          member_id: memberId,
          OR: [{ end_date: null }, { end_date: { gte: requestedStart } }],
        },
        orderBy: { start_date: "desc" },
      });

      if (current && current.trainer_id === newTrainerId) {
        throw new ConflictError("Member is already assigned to this trainer");
      }

      let effectiveStart = requestedStart;
      if (current) {
        if (current.start_date < requestedStart) {
          await tx.member_trainer_assignments.update({
            where: { id: current.id },
            data: { end_date: addDaysToDate(requestedStart, -1) },
          });
        } else {
          // Same-day reassignment: close current on its start_date and start new trainer the next day
          await tx.member_trainer_assignments.update({
            where: { id: current.id },
            data: { end_date: current.start_date },
          });
          effectiveStart = addDaysToDate(current.start_date, 1);
        }
      }

      const nextAssignment = await tx.member_trainer_assignments.create({
        data: {
          member_id: memberId,
          trainer_id: newTrainerId,
          start_date: effectiveStart,
          reason: input.reason,
          assigned_by: actor.userId,
        },
      });

      await recordAuditLog(tx, {
        actorId: actor.userId,
        action: "trainer.member_reassigned",
        entityType: "member_trainer_assignment",
        entityId: nextAssignment.id.toString(),
        beforeData: current
          ? {
              previousAssignmentId: current.id.toString(),
              previousTrainerId: current.trainer_id.toString(),
            }
          : null,
        afterData: {
          memberId: memberId.toString(),
          newTrainerId: newTrainerId.toString(),
          startDate: formatDateOnly(effectiveStart),
          reason: input.reason,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return nextAssignment;
    });

    return {
      id: created.id.toString(),
      memberId: created.member_id.toString(),
      trainerId: created.trainer_id.toString(),
      startDate: created.start_date,
      endDate: created.end_date,
      reason: created.reason,
      createdAt: created.created_at,
    };
  } catch (error) {
    handleAssignmentOverlapError(error);
  }
}

export async function endTrainerAssignment(
  assignmentId: bigint,
  input: EndAssignmentInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const existing = await prisma.member_trainer_assignments.findUnique({
    where: { id: assignmentId },
  });
  if (!existing) {
    throw new NotFoundError("Trainer assignment not found");
  }

  const endDate = input.endDate
    ? parseDateOnly(input.endDate)
    : getGymTodayDate();

  if (endDate < existing.start_date) {
    throw new ValidationError("endDate cannot be before assignment startDate");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const assignment = await tx.member_trainer_assignments.update({
      where: { id: assignmentId },
      data: {
        end_date: endDate,
        ...(input.reason !== undefined ? { reason: input.reason } : {}),
      },
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "trainer.assignment_ended",
      entityType: "member_trainer_assignment",
      entityId: assignmentId.toString(),
      afterData: {
        endDate: formatDateOnly(endDate),
        reason: input.reason ?? null,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return assignment;
  });

  return {
    id: updated.id.toString(),
    memberId: updated.member_id.toString(),
    trainerId: updated.trainer_id.toString(),
    startDate: updated.start_date,
    endDate: updated.end_date,
    reason: updated.reason,
  };
}

export async function listAssignmentHistory(
  query: ListAssignmentsQuery,
  actor: AuthContext
) {
  const where: Prisma.member_trainer_assignmentsWhereInput = {};
  const gymToday = getGymTodayDate();

  if (actor.role === "trainer") {
    const trainer = await prisma.trainers.findUnique({
      where: { user_id: actor.userId },
      select: { id: true },
    });
    if (!trainer) {
      return { items: [], total: 0, page: query.page, limit: query.limit };
    }
    where.trainer_id = trainer.id;
  } else if (query.trainerId) {
    where.trainer_id = parseBigIntId(query.trainerId, "trainer ID");
  }

  if (query.memberId) {
    where.member_id = parseBigIntId(query.memberId, "member ID");
  }

  if (query.activeOnly) {
    where.start_date = { lte: gymToday };
    where.OR = [{ end_date: null }, { end_date: { gte: gymToday } }];
  }

  const skip = (query.page - 1) * query.limit;
  const total = await prisma.member_trainer_assignments.count({ where });
  const rows = await prisma.member_trainer_assignments.findMany({
    where,
    orderBy: { start_date: "desc" },
    skip,
    take: query.limit,
    include: {
      members: {
        select: {
          id: true,
          membership_code: true,
          users_members_user_idTousers: { select: { full_name: true } },
        },
      },
      trainers: {
        select: {
          id: true,
          staff_profiles: {
            select: { users: { select: { full_name: true } } },
          },
        },
      },
    },
  });

  return {
    items: rows.map((a) => ({
      id: a.id.toString(),
      memberId: a.member_id.toString(),
      memberName: a.members.users_members_user_idTousers.full_name,
      membershipCode: a.members.membership_code,
      trainerId: a.trainer_id.toString(),
      trainerName: a.trainers.staff_profiles.users.full_name,
      startDate: a.start_date,
      endDate: a.end_date,
      reason: a.reason,
      createdAt: a.created_at,
    })),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function getOwnAssignedTrainer(actor: AuthContext) {
  const member = await prisma.members.findUnique({
    where: { user_id: actor.userId },
    select: { id: true },
  });
  if (!member) {
    throw new NotFoundError("Member profile not found for this account");
  }

  const current = await prisma.v_current_trainer.findFirst({
    where: { member_id: member.id },
  });

  let currentTrainer = null;
  if (current?.trainer_id) {
    const tr = await prisma.trainers.findUnique({
      where: { id: current.trainer_id },
      include: TRAINER_INCLUDE,
    });
    if (tr) {
      currentTrainer = {
        ...formatTrainer(tr),
        since: current.since,
      };
    }
  }

  return { currentTrainer };
}


export async function getTrainerDashboard(actor: AuthContext) {
  const trainer = await prisma.trainers.findUnique({
    where: { user_id: actor.userId },
    include: {
      staff_profiles: {
        select: {
          employment_status: true,
          users: { select: { status: true } },
        },
      },
    },
  });

  if (
    !trainer ||
    !trainer.is_active ||
    trainer.staff_profiles.employment_status !== "active" ||
    trainer.staff_profiles.users.status !== "active"
  ) {
    throw new ForbiddenError("An active trainer profile is required");
  }

  const gymToday = getGymTodayDate();
  const sevenDaysFromToday = addDaysToDate(gymToday, 7);

  const currentMembers = await prisma.v_current_trainer.findMany({
    where: { trainer_id: trainer.id },
    select: { member_id: true },
  });
  const currentMemberIds = currentMembers
    .map((r) => r.member_id)
    .filter((id): id is bigint => id !== null);

  if (currentMemberIds.length === 0) {
    return {
      members_total: 0,
      off_plan: [],
      plans_ending_soon: [],
    };
  }

  const [offPlanRows, endingRows] = await Promise.all([
    prisma.$queryRaw<
      Array<{
        member_id: bigint;
        membership_code: string;
        full_name: string;
        phone: string;
        photo_url: string | null;
        planned_days: number;
        completed_this_week: number;
        last_workout_date: Date | null;
      }>
    >`
      SELECT m.id AS member_id,
             m.membership_code,
             u.full_name,
             u.phone,
             u.photo_url,
             vc.planned_days,
             vc.completed_this_week,
             (
               SELECT max(ws.session_date)
               FROM workout_sessions ws
               WHERE ws.member_id = m.id
                 AND ws.status = 'completed'
             ) AS last_workout_date
      FROM v_current_trainer ct
      JOIN member_workout_plans a
        ON a.member_id = ct.member_id
       AND a.status = 'active'
      JOIN v_weekly_completion vc ON vc.assignment_id = a.id
      JOIN members m ON m.id = ct.member_id
      JOIN users u ON u.id = m.user_id
      WHERE ct.trainer_id = ${trainer.id}
        AND a.start_date <= ${gymToday}::date
        AND (a.end_date IS NULL OR a.end_date >= ${gymToday}::date)
        AND vc.completed_this_week = 0
      ORDER BY u.full_name ASC, m.id ASC
    `,
    prisma.member_workout_plans.findMany({
      where: {
        member_id: { in: currentMemberIds },
        status: "active",
        start_date: { lte: gymToday },
        end_date: {
          gte: gymToday,
          lte: sevenDaysFromToday,
        },
      },
      orderBy: [{ end_date: "asc" }, { id: "asc" }],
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
        workout_plans: {
          select: { id: true, name: true },
        },
        trainers: {
          select: {
            id: true,
            staff_profiles: {
              select: { users: { select: { full_name: true } } },
            },
          },
        },
      },
    }),
  ]);

  return {
    members_total: currentMemberIds.length,
    off_plan: offPlanRows.map((r) => ({
      member: {
        id: r.member_id.toString(),
        membership_code: r.membership_code,
        full_name: r.full_name,
        phone: r.phone,
        photo_url: r.photo_url,
      },
      planned_days: Number(r.planned_days),
      completed_this_week: Number(r.completed_this_week),
      last_workout_date: r.last_workout_date
        ? formatDateOnly(r.last_workout_date)
        : null,
    })),
    plans_ending_soon: endingRows.map((a) => ({
      id: a.id.toString(),
      member: {
        id: a.members.id.toString(),
        membership_code: a.members.membership_code,
        full_name: a.members.users_members_user_idTousers.full_name,
        phone: a.members.users_members_user_idTousers.phone,
        photo_url: a.members.users_members_user_idTousers.photo_url,
      },
      plan: {
        id: a.workout_plans.id.toString(),
        name: a.workout_plans.name,
      },
      assigned_by: {
        id: a.trainers.id.toString(),
        full_name: a.trainers.staff_profiles.users.full_name,
      },
      start_date: formatDateOnly(a.start_date),
      end_date: a.end_date ? formatDateOnly(a.end_date) : null,
      status: a.status,
      end_reason: a.end_reason,
    })),
  };
}
