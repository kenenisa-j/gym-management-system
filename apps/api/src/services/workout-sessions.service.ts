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
  formatDateOnly,
  getGymTodayDate,
  parseDateOnly,
} from "@/lib/utils/date";
import {
  ListMemberSessionsQuery,
  ListMySessionsQuery,
  SessionExerciseInput,
  UpsertWorkoutSessionInput,
} from "@/validators/workout-sessions";

type SessionStatus = "in_progress" | "completed" | "abandoned";

const SESSION_DETAIL_INCLUDE = {
  workout_logs: {
    orderBy: { position: "asc" },
    include: {
      set_logs: {
        orderBy: { set_number: "asc" },
      },
    },
  },
} satisfies Prisma.workout_sessionsInclude;

const SESSION_SUMMARY_INCLUDE = {
  workout_days: {
    select: { title: true },
  },
  workout_logs: {
    select: {
      id: true,
      _count: {
        select: { set_logs: true },
      },
    },
  },
} satisfies Prisma.workout_sessionsInclude;

type SessionDetailRow = Prisma.workout_sessionsGetPayload<{
  include: typeof SESSION_DETAIL_INCLUDE;
}>;

type SessionSummaryRow = Prisma.workout_sessionsGetPayload<{
  include: typeof SESSION_SUMMARY_INCLUDE;
}>;

function formatSessionDetail(session: SessionDetailRow) {
  return {
    id: session.id.toString(),
    client_id: session.client_id,
    assignment_id: session.assignment_id
      ? session.assignment_id.toString()
      : null,
    day_id: session.day_id ? session.day_id.toString() : null,
    session_date: formatDateOnly(session.session_date),
    started_at: session.started_at,
    finished_at: session.finished_at,
    status: session.status,
    duration_seconds: session.duration_seconds,
    notes: session.notes,
    exercises: session.workout_logs.map((log) => ({
      id: log.id.toString(),
      exercise_id: log.exercise_id.toString(),
      source_day_exercise_id: log.source_day_exercise_id
        ? log.source_day_exercise_id.toString()
        : null,
      position: log.position,
      exercise_name: log.exercise_name,
      target_sets: log.target_sets,
      target_reps: log.target_reps,
      target_weight_kg:
        log.target_weight_kg !== null ? Number(log.target_weight_kg) : null,
      rest_seconds: log.rest_seconds,
      notes: log.notes,
      sets: log.set_logs.map((s) => ({
        id: s.id.toString(),
        client_id: s.client_id,
        set_number: s.set_number,
        reps_done: s.reps_done,
        weight_kg: Number(s.weight_kg),
        is_completed: s.is_completed,
        completed_at: s.completed_at,
      })),
    })),
  };
}

function formatSessionSummary(session: SessionSummaryRow) {
  const setCount = session.workout_logs.reduce(
    (sum, log) => sum + log._count.set_logs,
    0
  );

  return {
    id: session.id.toString(),
    client_id: session.client_id,
    session_date: formatDateOnly(session.session_date),
    status: session.status,
    duration_seconds: session.duration_seconds,
    day_title: session.workout_days?.title ?? null,
    exercise_count: session.workout_logs.length,
    set_count: setCount,
  };
}

/**
 * Pure state-machine evaluation for offline workout session sync:
 * - New or in_progress sessions can transition to in_progress, completed, or abandoned.
 * - Terminal sessions (completed/abandoned) reject status changes (409) and treat
 *   identical-status retries as safe idempotent no-ops.
 */
export function evaluateSessionTransition(
  existingStatus: SessionStatus | null,
  nextStatus: SessionStatus
): "create" | "update" | "idempotent_noop" {
  if (existingStatus === null) {
    return "create";
  }
  if (existingStatus === "in_progress") {
    return "update";
  }
  if (existingStatus === nextStatus) {
    return "idempotent_noop";
  }
  throw new ConflictError(
    `Cannot transition a ${existingStatus} workout session to ${nextStatus}`
  );
}

async function resolveAuthenticatedMember(actor: AuthContext) {
  if (actor.role !== "member") {
    throw new ForbiddenError("Only members can access personal workout sessions");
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

function isManagerActor(actor: AuthContext): boolean {
  return (
    actor.role === "owner" ||
    actor.role === "admin" ||
    actor.permissions.has("trainers.manage")
  );
}

async function assertTrainerCanViewMemberSessions(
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
      "An active trainer profile is required to view member workout sessions"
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
      "Trainers may only view workout sessions for members currently assigned to them"
    );
  }
}

async function validateAssignmentAndDay(
  memberId: bigint,
  assignmentId: number | null | undefined,
  dayId: number | null | undefined,
  isNewSession: boolean
) {
  let assignmentPlanId: bigint | null = null;

  if (assignmentId !== undefined && assignmentId !== null) {
    const assignment = await prisma.member_workout_plans.findUnique({
      where: { id: BigInt(assignmentId) },
      select: { id: true, member_id: true, plan_id: true, status: true },
    });
    if (!assignment) {
      throw new NotFoundError("Workout plan assignment not found");
    }
    if (assignment.member_id !== memberId) {
      throw new ForbiddenError(
        "You do not have permission to log sessions against this assignment"
      );
    }
    if (isNewSession && assignment.status !== "active") {
      throw new ValidationError(
        "New workout sessions can only be started for an active plan assignment"
      );
    }
    assignmentPlanId = assignment.plan_id;
  }

  if (dayId !== undefined && dayId !== null) {
    const day = await prisma.workout_days.findUnique({
      where: { id: BigInt(dayId) },
      select: { id: true, plan_id: true },
    });
    if (!day) {
      throw new NotFoundError("Workout day not found");
    }
    if (assignmentPlanId !== null && day.plan_id !== assignmentPlanId) {
      throw new ValidationError(
        "Workout day does not belong to the specified assignment's plan"
      );
    }
  }
}

async function validateNestedExercisesAndSources(
  exercises: SessionExerciseInput[],
  dayId: number | null | undefined
) {
  const uniqueExerciseIds = Array.from(
    new Set(exercises.map((e) => BigInt(e.exercise_id)))
  );
  if (uniqueExerciseIds.length > 0) {
    const found = await prisma.exercises.findMany({
      where: { id: { in: uniqueExerciseIds } },
      select: { id: true },
    });
    if (found.length !== uniqueExerciseIds.length) {
      const foundSet = new Set(found.map((e) => e.id.toString()));
      const missing = uniqueExerciseIds
        .filter((id) => !foundSet.has(id.toString()))
        .map((id) => id.toString());
      throw new ValidationError("Referenced exercise(s) not found", {
        missing_exercise_ids: missing,
      });
    }
  }

  const sourceIds = Array.from(
    new Set(
      exercises
        .map((e) => e.source_day_exercise_id)
        .filter((id): id is number => id !== undefined && id !== null)
        .map((id) => BigInt(id))
    )
  );
  if (sourceIds.length > 0) {
    const sourceRows = await prisma.workout_day_exercises.findMany({
      where: { id: { in: sourceIds } },
      select: { id: true, day_id: true, exercise_id: true },
    });
    const sourceMap = new Map(sourceRows.map((r) => [r.id.toString(), r]));

    for (const ex of exercises) {
      if (
        ex.source_day_exercise_id === undefined ||
        ex.source_day_exercise_id === null
      ) {
        continue;
      }
      const row = sourceMap.get(String(ex.source_day_exercise_id));
      if (!row) {
        throw new ValidationError("Referenced source_day_exercise_id not found", {
          source_day_exercise_id: ex.source_day_exercise_id,
        });
      }
      if (dayId !== undefined && dayId !== null && row.day_id !== BigInt(dayId)) {
        throw new ValidationError(
          "source_day_exercise_id does not belong to the specified day_id",
          { source_day_exercise_id: ex.source_day_exercise_id }
        );
      }
      if (row.exercise_id !== BigInt(ex.exercise_id)) {
        throw new ValidationError(
          "exercise_id does not match the referenced source_day_exercise_id",
          {
            source_day_exercise_id: ex.source_day_exercise_id,
            exercise_id: ex.exercise_id,
          }
        );
      }
    }
  }
}

async function syncSessionExerciseAndSetLogs(
  tx: Prisma.TransactionClient,
  sessionId: bigint,
  exercises: SessionExerciseInput[]
) {
  await tx.workout_logs.deleteMany({
    where: { session_id: sessionId },
  });

  for (const ex of exercises) {
    const log = await tx.workout_logs.create({
      data: {
        session_id: sessionId,
        exercise_id: BigInt(ex.exercise_id),
        source_day_exercise_id:
          ex.source_day_exercise_id !== undefined &&
          ex.source_day_exercise_id !== null
            ? BigInt(ex.source_day_exercise_id)
            : null,
        position: ex.position,
        exercise_name: ex.exercise_name,
        target_sets: ex.target_sets ?? null,
        target_reps: ex.target_reps ?? null,
        target_weight_kg: ex.target_weight_kg ?? null,
        rest_seconds: ex.rest_seconds ?? null,
        notes: ex.notes ?? null,
      },
    });

    if (ex.sets.length > 0) {
      await tx.set_logs.createMany({
        data: ex.sets.map((s) => ({
          client_id: s.client_id,
          workout_log_id: log.id,
          set_number: s.set_number,
          reps_done: s.reps_done,
          weight_kg: s.weight_kg,
          is_completed: s.is_completed,
          ...(s.completed_at
            ? { completed_at: new Date(s.completed_at) }
            : {}),
        })),
      });
    }
  }
}

function isUniqueViolation(error: unknown): boolean {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    return true;
  }
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes("23505");
}

async function executeUpsertTransaction(
  clientId: string,
  memberId: bigint,
  input: UpsertWorkoutSessionInput,
  actor: AuthContext,
  meta: ClientMetadata
): Promise<{ created: boolean; session: SessionDetailRow }> {
  const startedAt = new Date(input.started_at);
  const finishedAt = input.finished_at ? new Date(input.finished_at) : null;
  const sessionDate = input.session_date
    ? parseDateOnly(input.session_date)
    : getGymTodayDate(startedAt);

  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{ id: bigint; member_id: bigint; status: SessionStatus }>
    >`
      SELECT id, member_id, status
      FROM workout_sessions
      WHERE client_id = ${clientId}::uuid
      FOR UPDATE
    `;

    const existing = locked[0] ?? null;
    if (existing && existing.member_id !== memberId) {
      throw new ForbiddenError(
        "You do not have permission to modify this workout session"
      );
    }

    const mode = evaluateSessionTransition(
      existing ? existing.status : null,
      input.status
    );

    if (mode === "idempotent_noop" && existing) {
      const current = await tx.workout_sessions.findUniqueOrThrow({
        where: { id: existing.id },
        include: SESSION_DETAIL_INCLUDE,
      });
      return { created: false, session: current };
    }

    await validateAssignmentAndDay(
      memberId,
      input.assignment_id,
      input.day_id,
      mode === "create"
    );

    let sessionId: bigint;
    if (mode === "create") {
      const createdRow = await tx.workout_sessions.create({
        data: {
          client_id: clientId,
          member_id: memberId,
          assignment_id:
            input.assignment_id !== undefined && input.assignment_id !== null
              ? BigInt(input.assignment_id)
              : null,
          day_id:
            input.day_id !== undefined && input.day_id !== null
              ? BigInt(input.day_id)
              : null,
          session_date: sessionDate,
          started_at: startedAt,
          finished_at: finishedAt,
          status: input.status,
          notes: input.notes ?? null,
        },
        select: { id: true },
      });
      sessionId = createdRow.id;
    } else {
      sessionId = existing!.id;
      await tx.workout_sessions.update({
        where: { id: sessionId },
        data: {
          assignment_id:
            input.assignment_id !== undefined && input.assignment_id !== null
              ? BigInt(input.assignment_id)
              : null,
          day_id:
            input.day_id !== undefined && input.day_id !== null
              ? BigInt(input.day_id)
              : null,
          session_date: sessionDate,
          started_at: startedAt,
          finished_at: finishedAt,
          status: input.status,
          notes: input.notes ?? null,
        },
      });
    }

    await syncSessionExerciseAndSetLogs(tx, sessionId, input.exercises);

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action:
        mode === "create"
          ? "workout_session.created"
          : `workout_session.${input.status === "in_progress" ? "updated" : input.status}`,
      entityType: "workout_session",
      entityId: sessionId.toString(),
      afterData: {
        clientId,
        memberId: memberId.toString(),
        status: input.status,
        exerciseCount: input.exercises.length,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const fullSession = await tx.workout_sessions.findUniqueOrThrow({
      where: { id: sessionId },
      include: SESSION_DETAIL_INCLUDE,
    });

    return { created: mode === "create", session: fullSession };
  });
}

export async function upsertWorkoutSession(
  clientId: string,
  input: UpsertWorkoutSessionInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const member = await resolveAuthenticatedMember(actor);
  await validateNestedExercisesAndSources(input.exercises, input.day_id);

  try {
    const result = await executeUpsertTransaction(
      clientId,
      member.id,
      input,
      actor,
      meta
    );
    return {
      created: result.created,
      session: formatSessionDetail(result.session),
    };
  } catch (error) {
    if (!isUniqueViolation(error)) {
      throw error;
    }

    // Handle concurrent first-upload race on workout_sessions.client_id
    const racedSession = await prisma.workout_sessions.findUnique({
      where: { client_id: clientId },
      select: { id: true, member_id: true },
    });
    if (racedSession && racedSession.member_id !== member.id) {
      throw new ForbiddenError(
        "You do not have permission to modify this workout session"
      );
    }
    if (racedSession) {
      const retried = await executeUpsertTransaction(
        clientId,
        member.id,
        input,
        actor,
        meta
      );
      return {
        created: false,
        session: formatSessionDetail(retried.session),
      };
    }

    // Otherwise unique violation came from a set client_id belonging to another session
    throw new ConflictError(
      "One or more set client_id values conflict with an existing set log"
    );
  }
}

export async function getMyWorkoutSessionById(
  sessionId: bigint,
  actor: AuthContext
) {
  const member = await resolveAuthenticatedMember(actor);
  const session = await prisma.workout_sessions.findUnique({
    where: { id: sessionId },
    include: SESSION_DETAIL_INCLUDE,
  });
  if (!session || session.member_id !== member.id) {
    throw new NotFoundError("Workout session not found");
  }

  return formatSessionDetail(session);
}

export async function listMyWorkoutSessions(
  query: ListMySessionsQuery,
  actor: AuthContext
) {
  const member = await resolveAuthenticatedMember(actor);
  const where: Prisma.workout_sessionsWhereInput = {
    member_id: member.id,
  };

  if (query.from || query.to) {
    where.session_date = {
      ...(query.from ? { gte: parseDateOnly(query.from) } : {}),
      ...(query.to ? { lte: parseDateOnly(query.to) } : {}),
    };
  }

  const skip = (query.page - 1) * query.page_size;
  const total = await prisma.workout_sessions.count({ where });
  const rows = await prisma.workout_sessions.findMany({
    where,
    orderBy: [{ session_date: "desc" }, { started_at: "desc" }],
    skip,
    take: query.page_size,
    include: SESSION_SUMMARY_INCLUDE,
  });

  return {
    items: rows.map(formatSessionSummary),
    total,
    page: query.page,
    limit: query.page_size,
  };
}

export async function listMemberWorkoutSessions(
  memberId: bigint,
  query: ListMemberSessionsQuery,
  actor: AuthContext
) {
  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: { id: true },
  });
  if (!member) {
    throw new NotFoundError("Member not found");
  }

  await assertTrainerCanViewMemberSessions(actor, memberId);

  const where: Prisma.workout_sessionsWhereInput = {
    member_id: memberId,
  };
  const skip = (query.page - 1) * query.page_size;
  const total = await prisma.workout_sessions.count({ where });
  const rows = await prisma.workout_sessions.findMany({
    where,
    orderBy: [{ session_date: "desc" }, { started_at: "desc" }],
    skip,
    take: query.page_size,
    include: SESSION_SUMMARY_INCLUDE,
  });

  return {
    items: rows.map(formatSessionSummary),
    total,
    page: query.page,
    limit: query.page_size,
  };
}
