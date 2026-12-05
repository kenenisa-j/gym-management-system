import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors/app-error";
import { ClientMetadata } from "@/lib/http/request";
import { recordAuditLog } from "@/lib/audit/audit-log";
import {
  CreateExerciseInput,
  ListExercisesQuery,
  UpdateExerciseInput,
  UpsertExerciseTranslationInput,
  UpsertNamedTranslationInput,
} from "@/validators/exercises";

type LangCode = "en" | "am" | "om";

const EXERCISE_INCLUDE = {
  muscle_groups: {
    include: {
      muscle_group_translations: {
        select: { language: true, name: true },
      },
    },
  },
  equipment_types: {
    include: {
      equipment_type_translations: {
        select: { language: true, name: true },
      },
    },
  },
  exercise_secondary_muscles: {
    orderBy: { muscle_group_id: "asc" },
    include: {
      muscle_groups: {
        include: {
          muscle_group_translations: {
            select: { language: true, name: true },
          },
        },
      },
    },
  },
  exercise_translations: {
    select: {
      language: true,
      name: true,
      instructions: true,
      updated_at: true,
    },
  },
} satisfies Prisma.exercisesInclude;

type ExerciseWithRelations = Prisma.exercisesGetPayload<{
  include: typeof EXERCISE_INCLUDE;
}>;

function resolveLanguage(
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

function canViewInactiveExercises(actor: AuthContext): boolean {
  return (
    actor.permissions.has("exercises.manage") ||
    actor.permissions.has("workout_plans.manage")
  );
}

function pickTranslatedName(
  baseName: string,
  translations: Array<{ language: string; name: string }>,
  lang: LangCode
): string {
  if (lang === "en") return baseName;
  return translations.find((t) => t.language === lang)?.name ?? baseName;
}

function formatExercise(ex: ExerciseWithRelations, lang: LangCode) {
  const exTr =
    lang !== "en"
      ? ex.exercise_translations.find((t) => t.language === lang)
      : undefined;

  return {
    id: ex.id.toString(),
    name: exTr?.name ?? ex.name,
    base_name: ex.name,
    primary_muscle: {
      id: ex.muscle_groups.id,
      name: pickTranslatedName(
        ex.muscle_groups.name,
        ex.muscle_groups.muscle_group_translations,
        lang
      ),
    },
    secondary_muscles: ex.exercise_secondary_muscles.map((sm) => ({
      id: sm.muscle_groups.id,
      name: pickTranslatedName(
        sm.muscle_groups.name,
        sm.muscle_groups.muscle_group_translations,
        lang
      ),
    })),
    equipment: {
      id: ex.equipment_types.id,
      name: pickTranslatedName(
        ex.equipment_types.name,
        ex.equipment_types.equipment_type_translations,
        lang
      ),
    },
    exercise_type: ex.exercise_type,
    difficulty: ex.difficulty,
    instructions: exTr?.instructions ?? ex.instructions,
    base_instructions: ex.instructions,
    is_active: ex.is_active,
    translations: ex.exercise_translations.map((t) => ({
      language: t.language,
      name: t.name,
      instructions: t.instructions,
      updated_at: t.updated_at,
    })),
    created_at: ex.created_at,
    updated_at: ex.updated_at,
  };
}

async function assertMusclesAndEquipmentExist(
  muscleIds: number[],
  equipmentId?: number
) {
  const uniqueMuscles = Array.from(new Set(muscleIds));
  if (uniqueMuscles.length > 0) {
    const foundMuscles = await prisma.muscle_groups.findMany({
      where: { id: { in: uniqueMuscles } },
      select: { id: true },
    });
    if (foundMuscles.length !== uniqueMuscles.length) {
      const foundSet = new Set(foundMuscles.map((m) => m.id));
      const missing = uniqueMuscles.filter((id) => !foundSet.has(id));
      throw new ValidationError("Referenced muscle group(s) not found", {
        missing_muscle_ids: missing,
      });
    }
  }

  if (equipmentId !== undefined) {
    const equipment = await prisma.equipment_types.findUnique({
      where: { id: equipmentId },
      select: { id: true },
    });
    if (!equipment) {
      throw new ValidationError("Referenced equipment type not found", {
        equipment_id: equipmentId,
      });
    }
  }
}

export async function listExercises(
  query: ListExercisesQuery,
  actor: AuthContext
) {
  const lang = resolveLanguage(query.lang, actor);
  const canSeeInactive = canViewInactiveExercises(actor);
  const where: Prisma.exercisesWhereInput = {};

  if (!canSeeInactive) {
    where.is_active = true;
  } else if (query.active !== undefined) {
    where.is_active = query.active;
  }

  if (query.muscle_id !== undefined) {
    where.primary_muscle_id = query.muscle_id;
  }
  if (query.equipment_id !== undefined) {
    where.equipment_id = query.equipment_id;
  }
  if (query.difficulty !== undefined) {
    where.difficulty = query.difficulty;
  }
  if (query.exercise_type !== undefined) {
    where.exercise_type = query.exercise_type;
  }

  if (query.q) {
    const term = query.q.trim();
    where.OR = [
      { name: { contains: term, mode: "insensitive" } },
      {
        exercise_translations: {
          some: { name: { contains: term, mode: "insensitive" } },
        },
      },
    ];
  }

  const skip = (query.page - 1) * query.page_size;
  const total = await prisma.exercises.count({ where });
  const rows = await prisma.exercises.findMany({
    where,
    orderBy: { name: "asc" },
    skip,
    take: query.page_size,
    include: EXERCISE_INCLUDE,
  });

  return {
    items: rows.map((ex) => formatExercise(ex, lang)),
    total,
    page: query.page,
    limit: query.page_size,
  };
}

export async function getExerciseById(
  exerciseId: bigint,
  actor: AuthContext,
  explicitLang?: LangCode
) {
  const lang = resolveLanguage(explicitLang, actor);
  const exercise = await prisma.exercises.findUnique({
    where: { id: exerciseId },
    include: EXERCISE_INCLUDE,
  });

  if (!exercise) {
    throw new NotFoundError("Exercise not found");
  }

  if (!exercise.is_active && !canViewInactiveExercises(actor)) {
    throw new NotFoundError("Exercise not found");
  }

  return formatExercise(exercise, lang);
}

export async function createExercise(
  input: CreateExerciseInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  await assertMusclesAndEquipmentExist(
    [input.primary_muscle_id, ...input.secondary_muscle_ids],
    input.equipment_id
  );

  const duplicate = await prisma.exercises.findFirst({
    where: { name: { equals: input.name, mode: "insensitive" } },
    select: { id: true },
  });
  if (duplicate) {
    throw new ConflictError("An exercise with this name already exists");
  }

  const created = await prisma.$transaction(async (tx) => {
    const exercise = await tx.exercises.create({
      data: {
        name: input.name,
        primary_muscle_id: input.primary_muscle_id,
        equipment_id: input.equipment_id,
        exercise_type: input.exercise_type,
        difficulty: input.difficulty,
        instructions: input.instructions ?? null,
        is_active: input.is_active,
        created_by: actor.userId,
      },
    });

    if (input.secondary_muscle_ids.length > 0) {
      await tx.exercise_secondary_muscles.createMany({
        data: input.secondary_muscle_ids.map((muscleGroupId) => ({
          exercise_id: exercise.id,
          muscle_group_id: muscleGroupId,
        })),
      });
    }

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "exercise.created",
      entityType: "exercise",
      entityId: exercise.id.toString(),
      afterData: {
        name: exercise.name,
        primaryMuscleId: exercise.primary_muscle_id,
        secondaryMuscleIds: input.secondary_muscle_ids,
        equipmentId: exercise.equipment_id,
        exerciseType: exercise.exercise_type,
        difficulty: exercise.difficulty,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return tx.exercises.findUniqueOrThrow({
      where: { id: exercise.id },
      include: EXERCISE_INCLUDE,
    });
  });

  return formatExercise(created, "en");
}

export async function updateExercise(
  exerciseId: bigint,
  input: UpdateExerciseInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const existing = await prisma.exercises.findUnique({
    where: { id: exerciseId },
    include: {
      exercise_secondary_muscles: { select: { muscle_group_id: true } },
    },
  });
  if (!existing) {
    throw new NotFoundError("Exercise not found");
  }

  const nextPrimary = input.primary_muscle_id ?? existing.primary_muscle_id;
  const nextSecondary =
    input.secondary_muscle_ids ??
    existing.exercise_secondary_muscles.map((sm) => sm.muscle_group_id);

  if (nextSecondary.includes(nextPrimary)) {
    throw new ValidationError(
      "primary_muscle_id cannot also appear in secondary_muscle_ids"
    );
  }

  const musclesToVerify: number[] = [];
  if (input.primary_muscle_id !== undefined) {
    musclesToVerify.push(input.primary_muscle_id);
  }
  if (input.secondary_muscle_ids !== undefined) {
    musclesToVerify.push(...input.secondary_muscle_ids);
  }

  await assertMusclesAndEquipmentExist(musclesToVerify, input.equipment_id);

  if (input.name && input.name.toLowerCase() !== existing.name.toLowerCase()) {
    const duplicate = await prisma.exercises.findFirst({
      where: {
        name: { equals: input.name, mode: "insensitive" },
        id: { not: exerciseId },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictError("An exercise with this name already exists");
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.exercises.update({
      where: { id: exerciseId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.primary_muscle_id !== undefined
          ? { primary_muscle_id: input.primary_muscle_id }
          : {}),
        ...(input.equipment_id !== undefined
          ? { equipment_id: input.equipment_id }
          : {}),
        ...(input.exercise_type !== undefined
          ? { exercise_type: input.exercise_type }
          : {}),
        ...(input.difficulty !== undefined
          ? { difficulty: input.difficulty }
          : {}),
        ...(input.instructions !== undefined
          ? { instructions: input.instructions }
          : {}),
        ...(input.is_active !== undefined
          ? { is_active: input.is_active }
          : {}),
      },
    });

    if (input.secondary_muscle_ids !== undefined) {
      await tx.exercise_secondary_muscles.deleteMany({
        where: { exercise_id: exerciseId },
      });
      if (input.secondary_muscle_ids.length > 0) {
        await tx.exercise_secondary_muscles.createMany({
          data: input.secondary_muscle_ids.map((muscleGroupId) => ({
            exercise_id: exerciseId,
            muscle_group_id: muscleGroupId,
          })),
        });
      }
    }

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "exercise.updated",
      entityType: "exercise",
      entityId: exerciseId.toString(),
      beforeData: {
        name: existing.name,
        primaryMuscleId: existing.primary_muscle_id,
        equipmentId: existing.equipment_id,
        isActive: existing.is_active,
      },
      afterData: input,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return tx.exercises.findUniqueOrThrow({
      where: { id: exerciseId },
      include: EXERCISE_INCLUDE,
    });
  });

  return formatExercise(updated, "en");
}

export async function upsertExerciseTranslation(
  exerciseId: bigint,
  language: "am" | "om",
  input: UpsertExerciseTranslationInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const exercise = await prisma.exercises.findUnique({
    where: { id: exerciseId },
    select: { id: true },
  });
  if (!exercise) {
    throw new NotFoundError("Exercise not found");
  }

  const saved = await prisma.$transaction(async (tx) => {
    const translation = await tx.exercise_translations.upsert({
      where: {
        exercise_id_language: { exercise_id: exerciseId, language },
      },
      create: {
        exercise_id: exerciseId,
        language,
        name: input.name,
        instructions: input.instructions ?? null,
        updated_by: actor.userId,
      },
      update: {
        name: input.name,
        instructions: input.instructions ?? null,
        updated_by: actor.userId,
        updated_at: new Date(),
      },
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "exercise.translation_saved",
      entityType: "exercise",
      entityId: exerciseId.toString(),
      afterData: { language, name: input.name },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return translation;
  });

  return {
    exercise_id: saved.exercise_id.toString(),
    language: saved.language,
    name: saved.name,
    instructions: saved.instructions,
    updated_at: saved.updated_at,
  };
}

export async function listMuscleGroups(
  actor: AuthContext,
  explicitLang?: LangCode
) {
  const lang = resolveLanguage(explicitLang, actor);
  const rows = await prisma.muscle_groups.findMany({
    orderBy: { id: "asc" },
    include: {
      muscle_group_translations: {
        select: { language: true, name: true },
      },
    },
  });

  return rows.map((mg) => ({
    id: mg.id,
    name: pickTranslatedName(mg.name, mg.muscle_group_translations, lang),
    base_name: mg.name,
  }));
}

export async function upsertMuscleGroupTranslation(
  muscleGroupId: number,
  language: "am" | "om",
  input: UpsertNamedTranslationInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const group = await prisma.muscle_groups.findUnique({
    where: { id: muscleGroupId },
    select: { id: true },
  });
  if (!group) {
    throw new NotFoundError("Muscle group not found");
  }

  const saved = await prisma.$transaction(async (tx) => {
    const translation = await tx.muscle_group_translations.upsert({
      where: {
        muscle_group_id_language: { muscle_group_id: muscleGroupId, language },
      },
      create: {
        muscle_group_id: muscleGroupId,
        language,
        name: input.name,
      },
      update: {
        name: input.name,
      },
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "muscle_group.translation_saved",
      entityType: "muscle_group",
      entityId: String(muscleGroupId),
      afterData: { language, name: input.name },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return translation;
  });

  return {
    muscle_group_id: saved.muscle_group_id,
    language: saved.language,
    name: saved.name,
  };
}

export async function listEquipmentTypes(
  actor: AuthContext,
  explicitLang?: LangCode
) {
  const lang = resolveLanguage(explicitLang, actor);
  const rows = await prisma.equipment_types.findMany({
    orderBy: { id: "asc" },
    include: {
      equipment_type_translations: {
        select: { language: true, name: true },
      },
    },
  });

  return rows.map((et) => ({
    id: et.id,
    name: pickTranslatedName(et.name, et.equipment_type_translations, lang),
    base_name: et.name,
  }));
}

export async function upsertEquipmentTranslation(
  equipmentTypeId: number,
  language: "am" | "om",
  input: UpsertNamedTranslationInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const equipment = await prisma.equipment_types.findUnique({
    where: { id: equipmentTypeId },
    select: { id: true },
  });
  if (!equipment) {
    throw new NotFoundError("Equipment type not found");
  }

  const saved = await prisma.$transaction(async (tx) => {
    const translation = await tx.equipment_type_translations.upsert({
      where: {
        equipment_type_id_language: {
          equipment_type_id: equipmentTypeId,
          language,
        },
      },
      create: {
        equipment_type_id: equipmentTypeId,
        language,
        name: input.name,
      },
      update: {
        name: input.name,
      },
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "equipment_type.translation_saved",
      entityType: "equipment_type",
      entityId: String(equipmentTypeId),
      afterData: { language, name: input.name },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return translation;
  });

  return {
    equipment_type_id: saved.equipment_type_id,
    language: saved.language,
    name: saved.name,
  };
}
