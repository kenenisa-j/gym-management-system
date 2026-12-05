import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors/app-error";
import { ClientMetadata } from "@/lib/http/request";
import { recordAuditLog } from "@/lib/audit/audit-log";
import {
  formatDateOnly,
  getGymTodayDate,
  parseDateOnly,
} from "@/lib/utils/date";
import {
  AssignPlanInput,
  CreateWorkoutPlanInput,
  EndAssignmentInput,
  ListAssignmentsQuery,
  ListWorkoutPlansQuery,
  ReplaceWorkoutPlanInput,
  UpdateAssignmentInput,
  WorkoutDayExerciseInput,
  WorkoutDayInput,
} from "@/validators/workout-plans";

type LangCode = "en" | "am" | "om";

const PLAN_DETAIL_INCLUDE = {
  trainers: {
    select: {
      id: true,
      staff_profiles: {
        select: {
          users: {
            select: { full_name: true },
          },
        },
      },
    },
  },
  workout_days: {
    orderBy: { weekday: "asc" },
    include: {
      workout_day_exercises: {
        orderBy: { position: "asc" },
        include: {
          exercises: {
            select: {
              id: true,
              name: true,
              exercise_translations: {
                select: { language: true, name: true },
              },
            },
          },
        },
      },
    },
  },
  _count: {
    select: {
      member_workout_plans: {
        where: { status: "active" },
      },
    },
  },
} satisfies Prisma.workout_plansInclude;

const PLAN_SUMMARY_INCLUDE = {
  trainers: {
    select: {
      id: true,
      staff_profiles: {
        select: {
          users: {
            select: { full_name: true },
          },
        },
      },
    },
  },
  _count: {
    select: {
      member_workout_plans: {
        where: { status: "active" },
      },
    },
  },
} satisfies Prisma.workout_plansInclude;

type PlanDetailRow = Prisma.workout_plansGetPayload<{
  include: typeof PLAN_DETAIL_INCLUDE;
}>;

type PlanSummaryRow = Prisma.workout_plansGetPayload<{
  include: typeof PLAN_SUMMARY_INCLUDE;
}>;

export function resolvePlanLanguage(
  explicitLang: LangCode | undefined,
  actor: AuthContext
): LangCode {
  if (explicitLang) return explicitLang;
  if (
    actor.preferredLanguage === "am" ||
    actor.preferredLanguage === "om" ||
    actor.preferredLanguage === "en"
  ) {
    return actor.preferredLanguage;
  }
  return "en";
}

function pickLocalizedExerciseName(
  baseName: string,
  translations: Array<{ language: string; name: string }>,
  lang: LangCode
): string {
  if (lang === "en") return baseName;
  return translations.find((t) => t.language === lang)?.name ?? baseName;
}

function formatPlanSummary(plan: PlanSummaryRow) {
  return {
    id: plan.id.toString(),
    name: plan.name,
    goal: plan.goal,
    difficulty: plan.difficulty,
    duration_weeks: plan.duration_weeks,
    days_per_week: plan.days_per_week,
    trainer: {
      id: plan.trainers.id.toString(),
      full_name: plan.trainers.staff_profiles.users.full_name,
    },
    for_member_id: plan.for_member_id ? plan.for_member_id.toString() : null,
    is_active: plan.is_active,
    assigned_members: plan._count.member_workout_plans,
    created_at: plan.created_at,
    updated_at: plan.updated_at,
  };
}

function formatPlanDetail(plan: PlanDetailRow, lang: LangCode) {
  return {
    id: plan.id.toString(),
    name: plan.name,
    description: plan.description,
    goal: plan.goal,
    difficulty: plan.difficulty,
    duration_weeks: plan.duration_weeks,
    days_per_week: plan.days_per_week,
    trainer: {
      id: plan.trainers.id.toString(),
      full_name: plan.trainers.staff_profiles.users.full_name,
    },
    for_member_id: plan.for_member_id ? plan.for_member_id.toString() : null,
    is_active: plan.is_active,
    assigned_members: plan._count.member_workout_plans,
    days: plan.workout_days.map((day) => ({
      id: day.id.toString(),
      weekday: day.weekday,
      title: day.title,
      is_rest: day.is_rest,
      notes: day.notes,
      exercises: day.workout_day_exercises.map((ex) => ({
        id: ex.id.toString(),
        exercise_id: ex.exercise_id.toString(),
        exercise_name: pickLocalizedExerciseName(
          ex.exercises.name,
          ex.exercises.exercise_translations,
          lang
        ),
        position: ex.position,
        sets: ex.sets,
        target_reps: ex.target_reps,
        target_reps_max: ex.target_reps_max,
        rest_seconds: ex.rest_seconds,
        target_weight_kg:
          ex.target_weight_kg !== null ? Number(ex.target_weight_kg) : null,
        instructions: ex.instructions,
      })),
    })),
    created_at: plan.created_at,
    updated_at: plan.updated_at,
  };
}

function isTrainerActive(trainer: {
  is_active: boolean;
  staff_profiles: {
    employment_status: string;
    users: { status: string };
  };
}): boolean {
  return (
    trainer.is_active &&
    trainer.staff_profiles.employment_status === "active" &&
    trainer.staff_profiles.users.status === "active"
  );
}

/**
 * Resolves the owning trainer ID according to the hybrid attribution policy:
 * - Trainers must use their own active trainer profile and cannot attribute to another trainer.
 * - Owner/Admin may specify an active trainer_id, or use their own active trainer profile.
 * - Owner/Admin without an active trainer profile must provide trainer_id (unless fallbackTrainerId is active).
 */
export async function resolvePlanTrainerId(
  actor: AuthContext,
  requestedTrainerId?: number,
  fallbackTrainerId?: bigint
): Promise<bigint> {
  const actorTrainer = await prisma.trainers.findUnique({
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

  const canAttributeOthers =
    actor.role === "owner" ||
    actor.role === "admin" ||
    actor.permissions.has("trainers.manage");

  if (!canAttributeOthers) {
    if (!actorTrainer || !isTrainerActive(actorTrainer)) {
      throw new ForbiddenError(
        "An active trainer profile is required to manage workout plans"
      );
    }
    if (
      requestedTrainerId !== undefined &&
      BigInt(requestedTrainerId) !== actorTrainer.id
    ) {
      throw new ForbiddenError(
        "Trainers cannot attribute workout plans to another trainer"
      );
    }
    return actorTrainer.id;
  }

  if (requestedTrainerId !== undefined) {
    const targetId = BigInt(requestedTrainerId);
    const targetTrainer = await prisma.trainers.findUnique({
      where: { id: targetId },
      include: {
        staff_profiles: {
          select: {
            employment_status: true,
            users: { select: { status: true } },
          },
        },
      },
    });
    if (!targetTrainer) {
      throw new NotFoundError("Selected trainer not found");
    }
    if (!isTrainerActive(targetTrainer)) {
      throw new ValidationError("Selected trainer is inactive or disabled");
    }
    return targetTrainer.id;
  }

  if (actorTrainer && isTrainerActive(actorTrainer)) {
    return actorTrainer.id;
  }

  if (fallbackTrainerId !== undefined) {
    const fallbackTrainer = await prisma.trainers.findUnique({
      where: { id: fallbackTrainerId },
      include: {
        staff_profiles: {
          select: {
            employment_status: true,
            users: { select: { status: true } },
          },
        },
      },
    });
    if (fallbackTrainer && isTrainerActive(fallbackTrainer)) {
      return fallbackTrainer.id;
    }
  }

  throw new ValidationError(
    "trainer_id is required when the signed-in user does not have an active trainer profile"
  );
}

async function assertExercisesAndMemberValid(
  days: WorkoutDayInput[],
  forMemberId: number | null | undefined
) {
  const exerciseIds = Array.from(
    new Set(
      days.flatMap((d) => d.exercises.map((ex) => BigInt(ex.exercise_id)))
    )
  );

  if (exerciseIds.length > 0) {
    const found = await prisma.exercises.findMany({
      where: { id: { in: exerciseIds } },
      select: { id: true, is_active: true },
    });
    const foundMap = new Map(found.map((e) => [e.id.toString(), e.is_active]));

    const missingIds = exerciseIds
      .filter((id) => !foundMap.has(id.toString()))
      .map((id) => id.toString());
    if (missingIds.length > 0) {
      throw new ValidationError("Referenced exercise(s) not found", {
        missing_exercise_ids: missingIds,
      });
    }

    const inactiveIds = exerciseIds
      .filter((id) => foundMap.get(id.toString()) === false)
      .map((id) => id.toString());
    if (inactiveIds.length > 0) {
      throw new ValidationError(
        "Inactive exercises cannot be scheduled in a workout plan",
        { inactive_exercise_ids: inactiveIds }
      );
    }
  }

  if (forMemberId !== undefined && forMemberId !== null) {
    const member = await prisma.members.findUnique({
      where: { id: BigInt(forMemberId) },
      select: { id: true },
    });
    if (!member) {
      throw new NotFoundError("Target member not found");
    }
  }
}

async function assertUniquePlanName(
  name: string,
  forMemberId: bigint | null,
  excludePlanId?: bigint
) {
  const duplicate = await prisma.workout_plans.findFirst({
    where: {
      name: { equals: name, mode: "insensitive" },
      for_member_id: forMemberId,
      ...(excludePlanId !== undefined ? { id: { not: excludePlanId } } : {}),
    },
    select: { id: true },
  });
  if (duplicate) {
    throw new ConflictError("A workout plan with this name already exists");
  }
}

function handlePrismaPlanWriteError(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    throw new ConflictError("A workout plan with this name already exists");
  }
  throw error;
}

export interface ExistingDayExerciseRecord {
  id: bigint;
  exercise_id: bigint;
  position: number;
}

export interface DayExerciseSyncPlan {
  toDeleteIds: bigint[];
  toUpdate: Array<{ id: bigint; input: WorkoutDayExerciseInput }>;
  toCreate: WorkoutDayExerciseInput[];
}

/**
 * Matches incoming day exercises against existing workout_day_exercises rows
 * by exercise_id (preserving row IDs so workout_logs.source_day_exercise_id
 * history stays intact across PUT replacements).
 */
export function buildDayExerciseSyncPlan(
  existing: ExistingDayExerciseRecord[],
  incoming: WorkoutDayExerciseInput[]
): DayExerciseSyncPlan {
  const remainingExisting = [...existing];
  const toUpdate: Array<{ id: bigint; input: WorkoutDayExerciseInput }> = [];
  const toCreate: WorkoutDayExerciseInput[] = [];

  for (const item of incoming) {
    const targetExerciseId = BigInt(item.exercise_id);
    const matchIdx = remainingExisting.findIndex(
      (ex) => ex.exercise_id === targetExerciseId && ex.position === item.position
    );
    const fallbackIdx =
      matchIdx !== -1
        ? matchIdx
        : remainingExisting.findIndex((ex) => ex.exercise_id === targetExerciseId);

    if (fallbackIdx !== -1) {
      const [matched] = remainingExisting.splice(fallbackIdx, 1);
      toUpdate.push({ id: matched.id, input: item });
    } else {
      toCreate.push(item);
    }
  }

  return {
    toDeleteIds: remainingExisting.map((ex) => ex.id),
    toUpdate,
    toCreate,
  };
}

export async function listWorkoutPlans(query: ListWorkoutPlansQuery) {
  const where: Prisma.workout_plansWhereInput = {};

  if (query.is_active !== undefined) {
    where.is_active = query.is_active;
  }
  if (query.goal !== undefined) {
    where.goal = query.goal;
  }
  if (query.difficulty !== undefined) {
    where.difficulty = query.difficulty;
  }
  if (query.trainer_id !== undefined) {
    where.trainer_id = BigInt(query.trainer_id);
  }
  if (query.for_member_id !== undefined) {
    where.for_member_id = BigInt(query.for_member_id);
  }
  if (query.q) {
    const term = query.q.trim();
    where.OR = [
      { name: { contains: term, mode: "insensitive" } },
      { description: { contains: term, mode: "insensitive" } },
    ];
  }

  const skip = (query.page - 1) * query.page_size;
  const total = await prisma.workout_plans.count({ where });
  const rows = await prisma.workout_plans.findMany({
    where,
    orderBy: [{ is_active: "desc" }, { created_at: "desc" }],
    skip,
    take: query.page_size,
    include: PLAN_SUMMARY_INCLUDE,
  });

  return {
    items: rows.map(formatPlanSummary),
    total,
    page: query.page,
    limit: query.page_size,
  };
}

export async function getWorkoutPlanById(
  planId: bigint,
  actor: AuthContext,
  explicitLang?: LangCode
) {
  const lang = resolvePlanLanguage(explicitLang, actor);
  const plan = await prisma.workout_plans.findUnique({
    where: { id: planId },
    include: PLAN_DETAIL_INCLUDE,
  });
  if (!plan) {
    throw new NotFoundError("Workout plan not found");
  }

  return formatPlanDetail(plan, lang);
}

export async function createWorkoutPlan(
  input: CreateWorkoutPlanInput,
  actor: AuthContext,
  meta: ClientMetadata,
  explicitLang?: LangCode
) {
  const lang = resolvePlanLanguage(explicitLang, actor);
  const trainerId = await resolvePlanTrainerId(actor, input.trainer_id);
  const forMemberId =
    input.for_member_id !== undefined && input.for_member_id !== null
      ? BigInt(input.for_member_id)
      : null;

  await assertExercisesAndMemberValid(input.days, input.for_member_id);
  await assertUniquePlanName(input.name, forMemberId);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const plan = await tx.workout_plans.create({
        data: {
          name: input.name,
          description: input.description ?? null,
          goal: input.goal,
          difficulty: input.difficulty,
          duration_weeks: input.duration_weeks ?? null,
          days_per_week: input.days_per_week,
          trainer_id: trainerId,
          for_member_id: forMemberId,
          is_active: true,
        },
      });

      for (const day of input.days) {
        const createdDay = await tx.workout_days.create({
          data: {
            plan_id: plan.id,
            weekday: day.weekday,
            title: day.title,
            is_rest: day.is_rest,
            notes: day.notes ?? null,
          },
        });

        if (day.exercises.length > 0) {
          await tx.workout_day_exercises.createMany({
            data: day.exercises.map((ex) => ({
              day_id: createdDay.id,
              exercise_id: BigInt(ex.exercise_id),
              position: ex.position,
              sets: ex.sets,
              target_reps: ex.target_reps,
              target_reps_max: ex.target_reps_max ?? null,
              rest_seconds: ex.rest_seconds,
              target_weight_kg: ex.target_weight_kg ?? null,
              instructions: ex.instructions ?? null,
            })),
          });
        }
      }

      await recordAuditLog(tx, {
        actorId: actor.userId,
        action: "workout_plan.created",
        entityType: "workout_plan",
        entityId: plan.id.toString(),
        afterData: {
          name: plan.name,
          goal: plan.goal,
          difficulty: plan.difficulty,
          daysPerWeek: plan.days_per_week,
          trainerId: trainerId.toString(),
          forMemberId: forMemberId?.toString() ?? null,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return tx.workout_plans.findUniqueOrThrow({
        where: { id: plan.id },
        include: PLAN_DETAIL_INCLUDE,
      });
    });

    return formatPlanDetail(created, lang);
  } catch (error) {
    handlePrismaPlanWriteError(error);
  }
}

export async function replaceWorkoutPlan(
  planId: bigint,
  input: ReplaceWorkoutPlanInput,
  actor: AuthContext,
  meta: ClientMetadata,
  explicitLang?: LangCode
) {
  const lang = resolvePlanLanguage(explicitLang, actor);
  const existing = await prisma.workout_plans.findUnique({
    where: { id: planId },
    include: {
      workout_days: {
        include: {
          workout_day_exercises: {
            select: { id: true, exercise_id: true, position: true },
          },
        },
      },
    },
  });
  if (!existing) {
    throw new NotFoundError("Workout plan not found");
  }

  const trainerId = await resolvePlanTrainerId(
    actor,
    input.trainer_id,
    existing.trainer_id
  );
  const forMemberId =
    input.for_member_id !== undefined && input.for_member_id !== null
      ? BigInt(input.for_member_id)
      : null;

  await assertExercisesAndMemberValid(input.days, input.for_member_id);
  await assertUniquePlanName(input.name, forMemberId, planId);

  try {
    const updated = await prisma.$transaction(async (tx) => {
      await tx.workout_plans.update({
        where: { id: planId },
        data: {
          name: input.name,
          description: input.description ?? null,
          goal: input.goal,
          difficulty: input.difficulty,
          duration_weeks: input.duration_weeks ?? null,
          days_per_week: input.days_per_week,
          trainer_id: trainerId,
          for_member_id: forMemberId,
        },
      });

      const existingByWeekday = new Map(
        existing.workout_days.map((d) => [d.weekday, d])
      );
      const incomingWeekdays = new Set(input.days.map((d) => d.weekday));

      // Remove days no longer present in the replaced schedule
      const removedDayIds = existing.workout_days
        .filter((d) => !incomingWeekdays.has(d.weekday))
        .map((d) => d.id);
      if (removedDayIds.length > 0) {
        await tx.workout_days.deleteMany({
          where: { id: { in: removedDayIds } },
        });
      }

      for (const day of input.days) {
        const matchedDay = existingByWeekday.get(day.weekday);
        if (!matchedDay) {
          const createdDay = await tx.workout_days.create({
            data: {
              plan_id: planId,
              weekday: day.weekday,
              title: day.title,
              is_rest: day.is_rest,
              notes: day.notes ?? null,
            },
          });
          if (day.exercises.length > 0) {
            await tx.workout_day_exercises.createMany({
              data: day.exercises.map((ex) => ({
                day_id: createdDay.id,
                exercise_id: BigInt(ex.exercise_id),
                position: ex.position,
                sets: ex.sets,
                target_reps: ex.target_reps,
                target_reps_max: ex.target_reps_max ?? null,
                rest_seconds: ex.rest_seconds,
                target_weight_kg: ex.target_weight_kg ?? null,
                instructions: ex.instructions ?? null,
              })),
            });
          }
          continue;
        }

        // Preserve workout_days.id so workout_sessions.day_id stays linked
        await tx.workout_days.update({
          where: { id: matchedDay.id },
          data: {
            title: day.title,
            is_rest: day.is_rest,
            notes: day.notes ?? null,
          },
        });

        const sync = buildDayExerciseSyncPlan(
          matchedDay.workout_day_exercises,
          day.exercises
        );

        if (sync.toDeleteIds.length > 0) {
          await tx.workout_day_exercises.deleteMany({
            where: { id: { in: sync.toDeleteIds } },
          });
        }

        for (const item of sync.toUpdate) {
          await tx.workout_day_exercises.update({
            where: { id: item.id },
            data: {
              position: item.input.position,
              sets: item.input.sets,
              target_reps: item.input.target_reps,
              target_reps_max: item.input.target_reps_max ?? null,
              rest_seconds: item.input.rest_seconds,
              target_weight_kg: item.input.target_weight_kg ?? null,
              instructions: item.input.instructions ?? null,
            },
          });
        }

        if (sync.toCreate.length > 0) {
          await tx.workout_day_exercises.createMany({
            data: sync.toCreate.map((ex) => ({
              day_id: matchedDay.id,
              exercise_id: BigInt(ex.exercise_id),
              position: ex.position,
              sets: ex.sets,
              target_reps: ex.target_reps,
              target_reps_max: ex.target_reps_max ?? null,
              rest_seconds: ex.rest_seconds,
              target_weight_kg: ex.target_weight_kg ?? null,
              instructions: ex.instructions ?? null,
            })),
          });
        }
      }

      await recordAuditLog(tx, {
        actorId: actor.userId,
        action: "workout_plan.replaced",
        entityType: "workout_plan",
        entityId: planId.toString(),
        beforeData: {
          name: existing.name,
          goal: existing.goal,
          difficulty: existing.difficulty,
          daysPerWeek: existing.days_per_week,
        },
        afterData: {
          name: input.name,
          goal: input.goal,
          difficulty: input.difficulty,
          daysPerWeek: input.days_per_week,
          trainerId: trainerId.toString(),
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return tx.workout_plans.findUniqueOrThrow({
        where: { id: planId },
        include: PLAN_DETAIL_INCLUDE,
      });
    });

    return formatPlanDetail(updated, lang);
  } catch (error) {
    handlePrismaPlanWriteError(error);
  }
}

async function generateDuplicatePlanName(
  sourceName: string,
  forMemberId: bigint | null
): Promise<string> {
  const baseCopy = `${sourceName} (Copy)`;
  const existing = await prisma.workout_plans.findMany({
    where: {
      for_member_id: forMemberId,
      name: { startsWith: baseCopy, mode: "insensitive" },
    },
    select: { name: true },
  });
  const taken = new Set(existing.map((r) => r.name.toLowerCase()));
  if (!taken.has(baseCopy.toLowerCase())) {
    return baseCopy;
  }

  let counter = 2;
  while (taken.has(`${sourceName} (Copy ${counter})`.toLowerCase())) {
    counter++;
  }
  return `${sourceName} (Copy ${counter})`;
}

export async function duplicateWorkoutPlan(
  planId: bigint,
  actor: AuthContext,
  meta: ClientMetadata,
  explicitTrainerId?: number,
  explicitLang?: LangCode
) {
  const lang = resolvePlanLanguage(explicitLang, actor);
  const source = await prisma.workout_plans.findUnique({
    where: { id: planId },
    include: {
      workout_days: {
        orderBy: { weekday: "asc" },
        include: {
          workout_day_exercises: {
            orderBy: { position: "asc" },
          },
        },
      },
    },
  });
  if (!source) {
    throw new NotFoundError("Workout plan not found");
  }

  const trainerId = await resolvePlanTrainerId(
    actor,
    explicitTrainerId,
    source.trainer_id
  );
  const copyName = await generateDuplicatePlanName(
    source.name,
    source.for_member_id
  );

  try {
    const duplicated = await prisma.$transaction(async (tx) => {
      const plan = await tx.workout_plans.create({
        data: {
          name: copyName,
          description: source.description,
          goal: source.goal,
          difficulty: source.difficulty,
          duration_weeks: source.duration_weeks,
          days_per_week: source.days_per_week,
          trainer_id: trainerId,
          for_member_id: source.for_member_id,
          is_active: true,
        },
      });

      for (const day of source.workout_days) {
        const createdDay = await tx.workout_days.create({
          data: {
            plan_id: plan.id,
            weekday: day.weekday,
            title: day.title,
            is_rest: day.is_rest,
            notes: day.notes,
          },
        });

        if (day.workout_day_exercises.length > 0) {
          await tx.workout_day_exercises.createMany({
            data: day.workout_day_exercises.map((ex) => ({
              day_id: createdDay.id,
              exercise_id: ex.exercise_id,
              position: ex.position,
              sets: ex.sets,
              target_reps: ex.target_reps,
              target_reps_max: ex.target_reps_max,
              rest_seconds: ex.rest_seconds,
              target_weight_kg: ex.target_weight_kg,
              instructions: ex.instructions,
            })),
          });
        }
      }

      await recordAuditLog(tx, {
        actorId: actor.userId,
        action: "workout_plan.duplicated",
        entityType: "workout_plan",
        entityId: plan.id.toString(),
        afterData: {
          sourcePlanId: source.id.toString(),
          name: plan.name,
          trainerId: trainerId.toString(),
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return tx.workout_plans.findUniqueOrThrow({
        where: { id: plan.id },
        include: PLAN_DETAIL_INCLUDE,
      });
    });

    return formatPlanDetail(duplicated, lang);
  } catch (error) {
    handlePrismaPlanWriteError(error);
  }
}

export async function deactivateWorkoutPlan(
  planId: bigint,
  actor: AuthContext,
  meta: ClientMetadata,
  explicitLang?: LangCode
) {
  const lang = resolvePlanLanguage(explicitLang, actor);
  const existing = await prisma.workout_plans.findUnique({
    where: { id: planId },
    select: { id: true, name: true, is_active: true },
  });
  if (!existing) {
    throw new NotFoundError("Workout plan not found");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const plan = await tx.workout_plans.update({
      where: { id: planId },
      data: { is_active: false },
      include: PLAN_DETAIL_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "workout_plan.deactivated",
      entityType: "workout_plan",
      entityId: planId.toString(),
      beforeData: { isActive: existing.is_active },
      afterData: { isActive: false },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return plan;
  });

  return formatPlanDetail(updated, lang);
}


// =====================================================================
// WORKOUT PLAN ASSIGNMENTS
// =====================================================================

const ASSIGNMENT_INCLUDE = {
  members: {
    select: {
      id: true,
      membership_code: true,
      users_members_user_idTousers: {
        select: { full_name: true, phone: true },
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
        select: {
          users: { select: { full_name: true } },
        },
      },
    },
  },
} satisfies Prisma.member_workout_plansInclude;

type AssignmentRow = Prisma.member_workout_plansGetPayload<{
  include: typeof ASSIGNMENT_INCLUDE;
}>;

function formatAssignment(a: AssignmentRow) {
  return {
    id: a.id.toString(),
    member: {
      id: a.members.id.toString(),
      membership_code: a.members.membership_code,
      full_name: a.members.users_members_user_idTousers.full_name,
      phone: a.members.users_members_user_idTousers.phone,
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
    ended_at: a.ended_at,
    end_reason: a.end_reason,
    created_at: a.created_at,
  };
}

export type AssignmentAction = "update" | "pause" | "resume" | "end";

/**
 * Pure state-machine guard for member_workout_plans transitions:
 * - active -> paused, update, end
 * - paused -> active (resume), update, end
 * - ended -> no transitions allowed
 */
export function assertAssignmentTransition(
  currentStatus: "active" | "paused" | "ended",
  action: AssignmentAction
): void {
  if (currentStatus === "ended") {
    throw new ConflictError("Ended assignments cannot be modified or transitioned");
  }
  if (action === "pause" && currentStatus !== "active") {
    throw new ConflictError("Only active assignments can be paused");
  }
  if (action === "resume" && currentStatus !== "paused") {
    throw new ConflictError("Only paused assignments can be resumed");
  }
}

function isOneActivePlanViolation(error: unknown): boolean {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    return true;
  }
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes("23505") || msg.includes("one_active_plan_per_member");
}

function isManagerActor(actor: AuthContext): boolean {
  return (
    actor.role === "owner" ||
    actor.role === "admin" ||
    actor.permissions.has("trainers.manage")
  );
}

async function getActiveActorTrainerId(actor: AuthContext): Promise<bigint> {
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
  if (!trainer || !isTrainerActive(trainer)) {
    throw new ForbiddenError(
      "An active trainer profile is required to manage member assignments"
    );
  }
  return trainer.id;
}

async function assertTrainerOwnsMembers(
  trainerId: bigint,
  memberIds: bigint[]
): Promise<void> {
  const gymToday = getGymTodayDate();
  const owned = await prisma.member_trainer_assignments.findMany({
    where: {
      trainer_id: trainerId,
      member_id: { in: memberIds },
      start_date: { lte: gymToday },
      OR: [{ end_date: null }, { end_date: { gte: gymToday } }],
    },
    select: { member_id: true },
  });
  const ownedSet = new Set(owned.map((r) => r.member_id.toString()));
  const unauthorized = memberIds.filter((id) => !ownedSet.has(id.toString()));
  if (unauthorized.length > 0) {
    throw new ForbiddenError(
      "Trainers may only manage workout plan assignments for members currently assigned to them"
    );
  }
}

export async function listAssignments(
  query: ListAssignmentsQuery,
  actor: AuthContext
) {
  const where: Prisma.member_workout_plansWhereInput = {};

  if (query.member_id !== undefined) {
    where.member_id = BigInt(query.member_id);
  }
  if (query.plan_id !== undefined) {
    where.plan_id = BigInt(query.plan_id);
  }
  if (query.status !== undefined) {
    where.status = query.status;
  }
  if (query.trainer_id !== undefined) {
    where.assigned_by = BigInt(query.trainer_id);
  }
  if (query.start_date_from || query.start_date_to) {
    where.start_date = {
      ...(query.start_date_from
        ? { gte: parseDateOnly(query.start_date_from) }
        : {}),
      ...(query.start_date_to
        ? { lte: parseDateOnly(query.start_date_to) }
        : {}),
    };
  }

  if (!isManagerActor(actor)) {
    const actorTrainerId = await getActiveActorTrainerId(actor);
    const gymToday = getGymTodayDate();
    where.members = {
      member_trainer_assignments: {
        some: {
          trainer_id: actorTrainerId,
          start_date: { lte: gymToday },
          OR: [{ end_date: null }, { end_date: { gte: gymToday } }],
        },
      },
    };
  }

  const skip = (query.page - 1) * query.page_size;
  const total = await prisma.member_workout_plans.count({ where });
  const rows = await prisma.member_workout_plans.findMany({
    where,
    orderBy: [{ start_date: "desc" }, { id: "desc" }],
    skip,
    take: query.page_size,
    include: ASSIGNMENT_INCLUDE,
  });

  return {
    items: rows.map(formatAssignment),
    total,
    page: query.page,
    limit: query.page_size,
  };
}

export async function createAssignments(
  input: AssignPlanInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const planId = BigInt(input.plan_id);
  const memberIds = input.member_ids.map((id) => BigInt(id));
  const assignedByTrainerId = await resolvePlanTrainerId(actor, input.trainer_id);

  const plan = await prisma.workout_plans.findUnique({
    where: { id: planId },
    select: { id: true, name: true, is_active: true, for_member_id: true },
  });
  if (!plan) {
    throw new NotFoundError("Workout plan not found");
  }
  if (!plan.is_active) {
    throw new ValidationError("Inactive workout plans cannot be assigned");
  }
  if (
    plan.for_member_id !== null &&
    memberIds.some((id) => id !== plan.for_member_id)
  ) {
    throw new ValidationError(
      "Member-specific workout plans can only be assigned to the designated member"
    );
  }

  const members = await prisma.members.findMany({
    where: { id: { in: memberIds } },
    select: {
      id: true,
      manual_status: true,
      users_members_user_idTousers: { select: { status: true } },
    },
  });
  if (members.length !== memberIds.length) {
    const foundSet = new Set(members.map((m) => m.id.toString()));
    const missing = memberIds
      .filter((id) => !foundSet.has(id.toString()))
      .map((id) => id.toString());
    throw new NotFoundError(
      `One or more members were not found: ${missing.join(", ")}`
    );
  }

  const inactiveMembers = members
    .filter(
      (m) =>
        m.manual_status === "inactive" ||
        m.manual_status === "suspended" ||
        m.users_members_user_idTousers.status !== "active"
    )
    .map((m) => m.id.toString());
  if (inactiveMembers.length > 0) {
    throw new ValidationError(
      "Inactive or suspended members cannot be assigned a workout plan",
      { inactive_member_ids: inactiveMembers }
    );
  }

  if (!isManagerActor(actor)) {
    await assertTrainerOwnsMembers(assignedByTrainerId, memberIds);
  }

  const startDate = parseDateOnly(input.start_date);
  const endDate = input.end_date ? parseDateOnly(input.end_date) : null;

  try {
    const created = await prisma.$transaction(async (tx) => {
      const existingActive = await tx.member_workout_plans.findMany({
        where: {
          member_id: { in: memberIds },
          status: "active",
        },
        select: { member_id: true },
      });
      if (existingActive.length > 0) {
        throw new AppError(
          "One or more members already have an active workout plan",
          409,
          "PLAN_ALREADY_ACTIVE",
          {
            member_ids: existingActive.map((a) => a.member_id.toString()),
          }
        );
      }

      const createdRows: AssignmentRow[] = [];
      for (const memberId of memberIds) {
        const row = await tx.member_workout_plans.create({
          data: {
            member_id: memberId,
            plan_id: planId,
            assigned_by: assignedByTrainerId,
            start_date: startDate,
            end_date: endDate,
            status: "active",
          },
          include: ASSIGNMENT_INCLUDE,
        });
        createdRows.push(row);

        await recordAuditLog(tx, {
          actorId: actor.userId,
          action: "workout_plan.assigned",
          entityType: "member_workout_plan",
          entityId: row.id.toString(),
          afterData: {
            memberId: memberId.toString(),
            planId: planId.toString(),
            assignedByTrainerId: assignedByTrainerId.toString(),
            startDate: input.start_date,
            endDate: input.end_date ?? null,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });
      }

      return createdRows;
    });

    return created.map(formatAssignment);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (isOneActivePlanViolation(error)) {
      const activeRows = await prisma.member_workout_plans.findMany({
        where: { member_id: { in: memberIds }, status: "active" },
        select: { member_id: true },
      });
      throw new AppError(
        "One or more members already have an active workout plan",
        409,
        "PLAN_ALREADY_ACTIVE",
        {
          member_ids:
            activeRows.length > 0
              ? activeRows.map((a) => a.member_id.toString())
              : memberIds.map((id) => id.toString()),
        }
      );
    }
    throw error;
  }
}

export async function updateAssignment(
  assignmentId: bigint,
  input: UpdateAssignmentInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const actorTrainerId = !isManagerActor(actor)
    ? await getActiveActorTrainerId(actor)
    : undefined;

  const updated = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: bigint }>>`
      SELECT id FROM member_workout_plans WHERE id = ${assignmentId} FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new NotFoundError("Workout plan assignment not found");
    }

    const existing = await tx.member_workout_plans.findUniqueOrThrow({
      where: { id: assignmentId },
    });

    if (actorTrainerId !== undefined) {
      await assertTrainerOwnsMembers(actorTrainerId, [existing.member_id]);
    }

    assertAssignmentTransition(existing.status, "update");

    const nextStartDate = input.start_date
      ? parseDateOnly(input.start_date)
      : existing.start_date;
    const nextEndDate =
      input.end_date === undefined
        ? existing.end_date
        : input.end_date === null
          ? null
          : parseDateOnly(input.end_date);

    if (nextEndDate && nextEndDate < nextStartDate) {
      throw new ValidationError("end_date must be on or after start_date");
    }

    const row = await tx.member_workout_plans.update({
      where: { id: assignmentId },
      data: {
        start_date: nextStartDate,
        end_date: nextEndDate,
      },
      include: ASSIGNMENT_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "workout_assignment.updated",
      entityType: "member_workout_plan",
      entityId: assignmentId.toString(),
      beforeData: {
        startDate: formatDateOnly(existing.start_date),
        endDate: existing.end_date ? formatDateOnly(existing.end_date) : null,
      },
      afterData: {
        startDate: formatDateOnly(nextStartDate),
        endDate: nextEndDate ? formatDateOnly(nextEndDate) : null,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return row;
  });

  return formatAssignment(updated);
}

export async function pauseAssignment(
  assignmentId: bigint,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const actorTrainerId = !isManagerActor(actor)
    ? await getActiveActorTrainerId(actor)
    : undefined;

  const updated = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: bigint }>>`
      SELECT id FROM member_workout_plans WHERE id = ${assignmentId} FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new NotFoundError("Workout plan assignment not found");
    }

    const existing = await tx.member_workout_plans.findUniqueOrThrow({
      where: { id: assignmentId },
    });

    if (actorTrainerId !== undefined) {
      await assertTrainerOwnsMembers(actorTrainerId, [existing.member_id]);
    }

    assertAssignmentTransition(existing.status, "pause");

    const row = await tx.member_workout_plans.update({
      where: { id: assignmentId },
      data: { status: "paused" },
      include: ASSIGNMENT_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "workout_assignment.paused",
      entityType: "member_workout_plan",
      entityId: assignmentId.toString(),
      beforeData: { status: existing.status },
      afterData: { status: "paused" },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return row;
  });

  return formatAssignment(updated);
}

export async function resumeAssignment(
  assignmentId: bigint,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const actorTrainerId = !isManagerActor(actor)
    ? await getActiveActorTrainerId(actor)
    : undefined;

  let targetMemberId: bigint | undefined;

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: bigint }>>`
        SELECT id FROM member_workout_plans WHERE id = ${assignmentId} FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundError("Workout plan assignment not found");
      }

      const existing = await tx.member_workout_plans.findUniqueOrThrow({
        where: { id: assignmentId },
      });
      targetMemberId = existing.member_id;

      if (actorTrainerId !== undefined) {
        await assertTrainerOwnsMembers(actorTrainerId, [existing.member_id]);
      }

      assertAssignmentTransition(existing.status, "resume");

      const conflicting = await tx.member_workout_plans.findFirst({
        where: {
          member_id: existing.member_id,
          status: "active",
          id: { not: assignmentId },
        },
        select: { id: true },
      });
      if (conflicting) {
        throw new AppError(
          "Member already has another active workout plan",
          409,
          "PLAN_ALREADY_ACTIVE",
          { member_ids: [existing.member_id.toString()] }
        );
      }

      const row = await tx.member_workout_plans.update({
        where: { id: assignmentId },
        data: { status: "active" },
        include: ASSIGNMENT_INCLUDE,
      });

      await recordAuditLog(tx, {
        actorId: actor.userId,
        action: "workout_assignment.resumed",
        entityType: "member_workout_plan",
        entityId: assignmentId.toString(),
        beforeData: { status: existing.status },
        afterData: { status: "active" },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return row;
    });

    return formatAssignment(updated);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (isOneActivePlanViolation(error)) {
      throw new AppError(
        "Member already has another active workout plan",
        409,
        "PLAN_ALREADY_ACTIVE",
        {
          member_ids: targetMemberId ? [targetMemberId.toString()] : [],
        }
      );
    }
    throw error;
  }
}

export async function endAssignment(
  assignmentId: bigint,
  input: EndAssignmentInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const actorTrainerId = !isManagerActor(actor)
    ? await getActiveActorTrainerId(actor)
    : undefined;

  const updated = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: bigint }>>`
      SELECT id FROM member_workout_plans WHERE id = ${assignmentId} FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new NotFoundError("Workout plan assignment not found");
    }

    const existing = await tx.member_workout_plans.findUniqueOrThrow({
      where: { id: assignmentId },
    });

    if (actorTrainerId !== undefined) {
      await assertTrainerOwnsMembers(actorTrainerId, [existing.member_id]);
    }

    assertAssignmentTransition(existing.status, "end");

    const endedAt = new Date();
    const row = await tx.member_workout_plans.update({
      where: { id: assignmentId },
      data: {
        status: "ended",
        ended_at: endedAt,
        end_reason: input.end_reason,
      },
      include: ASSIGNMENT_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "workout_assignment.ended",
      entityType: "member_workout_plan",
      entityId: assignmentId.toString(),
      beforeData: { status: existing.status },
      afterData: {
        status: "ended",
        endedAt: endedAt.toISOString(),
        endReason: input.end_reason,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return row;
  });

  return formatAssignment(updated);
}


// =====================================================================
// MEMBER WORKOUT ACCESS (/me/workout/today, /me/workout/plan)
// =====================================================================

/**
 * Converts a UTC-midnight gym calendar Date (from getGymTodayDate) into
 * ISO weekday: 1 = Monday ... 7 = Sunday (matching workout_days.weekday).
 */
export function getGymIsoWeekday(now = new Date()): number {
  const gymToday = getGymTodayDate(now);
  const utcDay = gymToday.getUTCDay();
  return utcDay === 0 ? 7 : utcDay;
}

async function resolveActiveMemberForWorkout(actor: AuthContext) {
  if (actor.role !== "member") {
    throw new ForbiddenError("Only members can access personal workout plans");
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

export async function getMyWorkoutPlan(
  actor: AuthContext,
  explicitLang?: LangCode
) {
  const member = await resolveActiveMemberForWorkout(actor);
  const lang = resolvePlanLanguage(explicitLang, actor);

  const assignment = await prisma.member_workout_plans.findFirst({
    where: {
      member_id: member.id,
      status: "active",
    },
    include: {
      ...ASSIGNMENT_INCLUDE,
      workout_plans: {
        include: PLAN_DETAIL_INCLUDE,
      },
    },
  });

  if (!assignment) {
    return {
      assignment: null,
      plan: null,
    };
  }

  return {
    assignment: formatAssignment(assignment),
    plan: formatPlanDetail(assignment.workout_plans, lang),
  };
}

export async function getMyTodayWorkout(
  actor: AuthContext,
  explicitLang?: LangCode,
  now = new Date()
) {
  const member = await resolveActiveMemberForWorkout(actor);
  const lang = resolvePlanLanguage(explicitLang, actor);
  const gymToday = getGymTodayDate(now);
  const todayWeekday = getGymIsoWeekday(now);

  const assignment = await prisma.member_workout_plans.findFirst({
    where: {
      member_id: member.id,
      status: "active",
      start_date: { lte: gymToday },
      OR: [{ end_date: null }, { end_date: { gte: gymToday } }],
    },
    include: {
      ...ASSIGNMENT_INCLUDE,
      workout_plans: {
        include: PLAN_DETAIL_INCLUDE,
      },
    },
  });

  if (!assignment) {
    return {
      assignment: null,
      day: null,
      is_rest: false,
      completed_today: false,
      session_id: null,
    };
  }

  const formattedPlan = formatPlanDetail(assignment.workout_plans, lang);
  const todayDay =
    formattedPlan.days.find((d) => d.weekday === todayWeekday) ?? null;

  const completedSession = await prisma.workout_sessions.findFirst({
    where: {
      member_id: member.id,
      assignment_id: assignment.id,
      session_date: gymToday,
      status: "completed",
    },
    orderBy: { finished_at: "desc" },
    select: { id: true },
  });

  return {
    assignment: formatAssignment(assignment),
    day: todayDay,
    is_rest: todayDay ? todayDay.is_rest : true,
    completed_today: Boolean(completedSession),
    session_id: completedSession ? completedSession.id.toString() : null,
  };
}
