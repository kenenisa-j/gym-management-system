import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import {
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
import { resolvePlanTrainerId } from "@/services/workout-plans.service";
import {
  CreateAssessmentInput,
  CreateMeasurementInput,
  StrengthProgressQuery,
} from "@/validators/progress";

function isManagerActor(actor: AuthContext): boolean {
  return (
    actor.role === "owner" ||
    actor.role === "admin" ||
    actor.permissions.has("trainers.manage")
  );
}

async function resolveAuthenticatedMember(actor: AuthContext) {
  if (actor.role !== "member") {
    throw new ForbiddenError(
      "Only members can access personal progress endpoints"
    );
  }

  const member = await prisma.members.findUnique({
    where: { user_id: actor.userId },
    select: { id: true, manual_status: true },
  });
  if (!member) {
    throw new NotFoundError("Member profile not found");
  }
  if (
    member.manual_status === "inactive" ||
    member.manual_status === "suspended"
  ) {
    throw new ForbiddenError(
      "Your member account is currently inactive or suspended"
    );
  }
  return member;
}

async function assertTrainerAssignedToMember(
  actor: AuthContext,
  memberId: bigint
) {
  if (isManagerActor(actor)) {
    return;
  }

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
    throw new ForbiddenError(
      "An active trainer profile is required to access member progress"
    );
  }

  const gymToday = getGymTodayDate();
  const assignment = await prisma.member_trainer_assignments.findFirst({
    where: {
      trainer_id: trainer.id,
      member_id: memberId,
      start_date: { lte: gymToday },
      OR: [{ end_date: null }, { end_date: { gte: gymToday } }],
    },
    select: { id: true },
  });

  if (!assignment) {
    throw new ForbiddenError(
      "Trainers may only access progress for members currently assigned to them"
    );
  }
}

async function resolveTargetMemberForStaff(
  memberId: bigint,
  actor: AuthContext,
  isWrite: boolean
) {
  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: {
      id: true,
      manual_status: true,
      users_members_user_idTousers: { select: { status: true } },
    },
  });
  if (!member) {
    throw new NotFoundError("Member not found");
  }

  if (
    isWrite &&
    (member.manual_status === "inactive" ||
      member.manual_status === "suspended" ||
      member.users_members_user_idTousers.status !== "active")
  ) {
    throw new ValidationError(
      "Cannot record measurements or assessments for an inactive or suspended member"
    );
  }

  await assertTrainerAssignedToMember(actor, memberId);
  return member;
}

function toNullableNumber(val: unknown): number | null {
  return val !== null && val !== undefined ? Number(val) : null;
}

function formatMeasurement(row: {
  id: bigint;
  member_id: bigint;
  measured_on: Date;
  weight_kg: unknown;
  height_cm: unknown;
  chest_cm: unknown;
  waist_cm: unknown;
  arm_cm: unknown;
  thigh_cm: unknown;
  body_fat_pct: unknown;
  notes: string | null;
  users: { id: bigint; full_name: string } | null;
}) {
  return {
    id: row.id.toString(),
    member_id: row.member_id.toString(),
    measured_on: formatDateOnly(row.measured_on),
    weight_kg: toNullableNumber(row.weight_kg),
    height_cm: toNullableNumber(row.height_cm),
    chest_cm: toNullableNumber(row.chest_cm),
    waist_cm: toNullableNumber(row.waist_cm),
    arm_cm: toNullableNumber(row.arm_cm),
    thigh_cm: toNullableNumber(row.thigh_cm),
    body_fat_pct: toNullableNumber(row.body_fat_pct),
    notes: row.notes,
    recorded_by: row.users
      ? {
          id: row.users.id.toString(),
          full_name: row.users.full_name,
        }
      : null,
  };
}

function formatAssessment(row: {
  id: bigint;
  assessed_on: Date;
  summary: string;
  goals: string | null;
  trainers: {
    id: bigint;
    staff_profiles: { users: { full_name: string } };
  };
}) {
  return {
    id: row.id.toString(),
    trainer: {
      id: row.trainers.id.toString(),
      full_name: row.trainers.staff_profiles.users.full_name,
    },
    assessed_on: formatDateOnly(row.assessed_on),
    summary: row.summary,
    goals: row.goals,
  };
}

// =====================================================================
// FITNESS ASSESSMENTS
// =====================================================================

export async function listMemberAssessments(
  memberId: bigint,
  actor: AuthContext
) {
  await resolveTargetMemberForStaff(memberId, actor, false);

  const rows = await prisma.fitness_assessments.findMany({
    where: { member_id: memberId },
    orderBy: [{ assessed_on: "desc" }, { id: "desc" }],
    include: {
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

  return rows.map(formatAssessment);
}

export async function createMemberAssessment(
  memberId: bigint,
  input: CreateAssessmentInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  await resolveTargetMemberForStaff(memberId, actor, true);
  const trainerId = await resolvePlanTrainerId(actor, input.trainer_id);
  const assessedOn = input.assessed_on
    ? parseDateOnly(input.assessed_on)
    : getGymTodayDate();

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.fitness_assessments.create({
      data: {
        member_id: memberId,
        trainer_id: trainerId,
        assessed_on: assessedOn,
        summary: input.summary,
        goals: input.goals ?? null,
      },
      include: {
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

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "fitness_assessment.created",
      entityType: "fitness_assessment",
      entityId: row.id.toString(),
      afterData: {
        memberId: memberId.toString(),
        trainerId: trainerId.toString(),
        assessedOn: formatDateOnly(assessedOn),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return row;
  });

  return formatAssessment(created);
}

// =====================================================================
// BODY MEASUREMENTS
// =====================================================================

const MEASUREMENT_INCLUDE = {
  users: {
    select: { id: true, full_name: true },
  },
} as const;

export async function listMyMeasurements(actor: AuthContext) {
  const member = await resolveAuthenticatedMember(actor);
  const rows = await prisma.body_measurements.findMany({
    where: { member_id: member.id },
    orderBy: [{ measured_on: "desc" }, { id: "desc" }],
    include: MEASUREMENT_INCLUDE,
  });
  return rows.map(formatMeasurement);
}

export async function listMemberMeasurements(
  memberId: bigint,
  actor: AuthContext
) {
  await resolveTargetMemberForStaff(memberId, actor, false);
  const rows = await prisma.body_measurements.findMany({
    where: { member_id: memberId },
    orderBy: [{ measured_on: "desc" }, { id: "desc" }],
    include: MEASUREMENT_INCLUDE,
  });
  return rows.map(formatMeasurement);
}

export async function createMemberMeasurement(
  memberId: bigint,
  input: CreateMeasurementInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  await resolveTargetMemberForStaff(memberId, actor, true);
  const measuredOn = input.measured_on
    ? parseDateOnly(input.measured_on)
    : getGymTodayDate();

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.body_measurements.create({
      data: {
        member_id: memberId,
        measured_on: measuredOn,
        weight_kg: input.weight_kg ?? null,
        height_cm: input.height_cm ?? null,
        chest_cm: input.chest_cm ?? null,
        waist_cm: input.waist_cm ?? null,
        arm_cm: input.arm_cm ?? null,
        thigh_cm: input.thigh_cm ?? null,
        body_fat_pct: input.body_fat_pct ?? null,
        notes: input.notes ?? null,
        recorded_by: actor.userId,
      },
      include: MEASUREMENT_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "body_measurement.created",
      entityType: "body_measurement",
      entityId: row.id.toString(),
      afterData: {
        memberId: memberId.toString(),
        measuredOn: formatDateOnly(measuredOn),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return row;
  });

  return formatMeasurement(created);
}

// =====================================================================
// STRENGTH PROGRESS (v_strength_progress)
// =====================================================================

async function queryStrengthProgress(
  memberId: bigint,
  query: StrengthProgressQuery
) {
  const rows = await prisma.v_strength_progress.findMany({
    where: {
      member_id: memberId,
      exercise_id: BigInt(query.exercise_id),
      ...(query.from || query.to
        ? {
            session_date: {
              ...(query.from ? { gte: parseDateOnly(query.from) } : {}),
              ...(query.to ? { lte: parseDateOnly(query.to) } : {}),
            },
          }
        : {}),
    },
    orderBy: { session_date: "asc" },
  });

  return rows
    .filter((r) => r.session_date !== null)
    .map((r) => ({
      session_date: formatDateOnly(r.session_date!),
      best_weight_kg: Number(r.best_weight_kg ?? 0),
      total_reps: Number(r.total_reps ?? 0),
      sets_done: Number(r.sets_done ?? 0),
    }));
}

export async function getMyStrengthProgress(
  query: StrengthProgressQuery,
  actor: AuthContext
) {
  const member = await resolveAuthenticatedMember(actor);
  return queryStrengthProgress(member.id, query);
}

export async function getMemberStrengthProgress(
  memberId: bigint,
  query: StrengthProgressQuery,
  actor: AuthContext
) {
  await resolveTargetMemberForStaff(memberId, actor, false);
  return queryStrengthProgress(memberId, query);
}

// =====================================================================
// CONSISTENCY PROGRESS (12-week summary + missed_days_last_30)
// =====================================================================

export interface ConsistencyPlanInput {
  start_date: Date;
  end_date: Date | null;
  days_per_week: number;
  scheduled_weekdays: number[]; // ISO weekdays 1..7 where is_rest = false
}

export function computeConsistencySummary(params: {
  gymToday: Date;
  completedSessionDates: Date[];
  totalCompleted: number;
  lastWorkoutDate: Date | null;
  activePlan: ConsistencyPlanInput | null;
}) {
  const {
    gymToday,
    completedSessionDates,
    totalCompleted,
    lastWorkoutDate,
    activePlan,
  } = params;

  const utcDay = gymToday.getUTCDay();
  const mondayOffset = utcDay === 0 ? 6 : utcDay - 1;
  const currentWeekStart = addDaysToDate(gymToday, -mondayOffset);

  const completedCountsByDate = new Map<string, number>();
  for (const d of completedSessionDates) {
    const key = formatDateOnly(d);
    completedCountsByDate.set(key, (completedCountsByDate.get(key) ?? 0) + 1);
  }

  const weekly: Array<{
    week_start: string;
    planned: number;
    completed: number;
  }> = [];

  for (let i = 11; i >= 0; i--) {
    const weekStart = addDaysToDate(currentWeekStart, -7 * i);
    const weekEnd = addDaysToDate(weekStart, 6);

    let completedInWeek = 0;
    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      const dateStr = formatDateOnly(addDaysToDate(weekStart, dayOffset));
      completedInWeek += completedCountsByDate.get(dateStr) ?? 0;
    }

    let plannedInWeek = 0;
    if (activePlan) {
      const overlapsStart = activePlan.start_date <= weekEnd;
      const overlapsEnd =
        activePlan.end_date === null || activePlan.end_date >= weekStart;
      if (overlapsStart && overlapsEnd) {
        plannedInWeek = activePlan.days_per_week;
      }
    }

    weekly.push({
      week_start: formatDateOnly(weekStart),
      planned: plannedInWeek,
      completed: completedInWeek,
    });
  }

  let missedDaysLast30 = 0;
  if (activePlan && activePlan.scheduled_weekdays.length > 0) {
    const windowStart = addDaysToDate(gymToday, -29);
    const effectiveStart =
      activePlan.start_date > windowStart ? activePlan.start_date : windowStart;
    const effectiveEnd =
      activePlan.end_date !== null && activePlan.end_date < gymToday
        ? activePlan.end_date
        : gymToday;

    if (effectiveStart <= effectiveEnd) {
      const scheduledSet = new Set(activePlan.scheduled_weekdays);
      for (
        let cur = effectiveStart;
        cur <= effectiveEnd;
        cur = addDaysToDate(cur, 1)
      ) {
        const d = cur.getUTCDay();
        const isoWeekday = d === 0 ? 7 : d;
        if (
          scheduledSet.has(isoWeekday) &&
          !completedCountsByDate.has(formatDateOnly(cur))
        ) {
          missedDaysLast30++;
        }
      }
    }
  }

  return {
    weekly,
    total_completed: totalCompleted,
    last_workout_date: lastWorkoutDate
      ? formatDateOnly(lastWorkoutDate)
      : null,
    missed_days_last_30: missedDaysLast30,
  };
}

export async function getMyConsistency(actor: AuthContext, now = new Date()) {
  const member = await resolveAuthenticatedMember(actor);
  const gymToday = getGymTodayDate(now);
  const utcDay = gymToday.getUTCDay();
  const mondayOffset = utcDay === 0 ? 6 : utcDay - 1;
  const twelveWeeksStart = addDaysToDate(gymToday, -mondayOffset - 7 * 11);

  const [recentCompleted, totalCompleted, latestSession, activeAssignment] =
    await Promise.all([
      prisma.workout_sessions.findMany({
        where: {
          member_id: member.id,
          status: "completed",
          session_date: { gte: twelveWeeksStart, lte: gymToday },
        },
        select: { session_date: true },
      }),
      prisma.workout_sessions.count({
        where: {
          member_id: member.id,
          status: "completed",
        },
      }),
      prisma.workout_sessions.findFirst({
        where: {
          member_id: member.id,
          status: "completed",
        },
        orderBy: [{ session_date: "desc" }, { finished_at: "desc" }],
        select: { session_date: true },
      }),
      prisma.member_workout_plans.findFirst({
        where: {
          member_id: member.id,
          status: "active",
        },
        select: {
          start_date: true,
          end_date: true,
          workout_plans: {
            select: {
              days_per_week: true,
              workout_days: {
                where: { is_rest: false },
                select: { weekday: true },
              },
            },
          },
        },
      }),
    ]);

  const activePlan: ConsistencyPlanInput | null = activeAssignment
    ? {
        start_date: activeAssignment.start_date,
        end_date: activeAssignment.end_date,
        days_per_week: activeAssignment.workout_plans.days_per_week,
        scheduled_weekdays:
          activeAssignment.workout_plans.workout_days.map((d) => d.weekday),
      }
    : null;

  return computeConsistencySummary({
    gymToday,
    completedSessionDates: recentCompleted.map((r) => r.session_date),
    totalCompleted,
    lastWorkoutDate: latestSession?.session_date ?? null,
    activePlan,
  });
}
