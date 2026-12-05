import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { signAccessToken } from "@/lib/security/tokens";
import { GET as listExercisesRoute, POST as createExerciseRoute } from "@/app/api/v1/exercises/route";
import { GET as getExerciseRoute, PATCH as patchExerciseRoute } from "@/app/api/v1/exercises/[id]/route";
import { PUT as putExerciseTranslationRoute } from "@/app/api/v1/exercises/[id]/translations/[lang]/route";
import { GET as listMuscleGroupsRoute } from "@/app/api/v1/muscle-groups/route";
import { PUT as putMuscleGroupTranslationRoute } from "@/app/api/v1/muscle-groups/[id]/translations/[lang]/route";
import { GET as listEquipmentTypesRoute } from "@/app/api/v1/equipment-types/route";
import { PUT as putEquipmentTranslationRoute } from "@/app/api/v1/equipment-types/[id]/translations/[lang]/route";

const suffix = Math.floor(100000 + Math.random() * 899999);
const managerPhone = `+251955${suffix}`;
const memberPhone = `+251956${suffix}`;

let managerUserId: bigint;
let memberUserId: bigint;
let managerToken: string;
let memberToken: string;

let primaryMuscleId: number;
let secondaryMuscleId: number;
let equipmentId: number;
const createdExerciseIds: bigint[] = [];

let prevMuscleAmTranslation: { name: string } | null = null;
let prevEquipmentOmTranslation: { name: string } | null = null;

function makeRequest(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): NextRequest {
  const headers = new Headers(options.headers ?? {});
  if (options.token) {
    headers.set("authorization", `Bearer ${options.token}`);
  }
  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
  }
  return new NextRequest(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

beforeAll(async () => {
  const ownerRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "owner" },
  });
  const memberRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "member" },
  });

  const managerUser = await prisma.users.create({
    data: {
      role_id: ownerRole.id,
      full_name: "Exercise Test Manager",
      phone: managerPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  managerUserId = managerUser.id;
  const managerSession = await prisma.refresh_tokens.create({
    data: {
      user_id: managerUser.id,
      token_hash: `test-ex-mgr-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  managerToken = signAccessToken(managerUser.id.toString(), "owner", {
    sessionId: managerSession.id.toString(),
  }).token;

  const memberUser = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "Exercise Test Member",
      phone: memberPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  memberUserId = memberUser.id;
  const memberSession = await prisma.refresh_tokens.create({
    data: {
      user_id: memberUser.id,
      token_hash: `test-ex-mem-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  memberToken = signAccessToken(memberUser.id.toString(), "member", {
    sessionId: memberSession.id.toString(),
  }).token;

  const muscles = await prisma.muscle_groups.findMany({
    orderBy: { id: "asc" },
    take: 2,
  });
  expect(muscles.length).toBeGreaterThanOrEqual(2);
  primaryMuscleId = muscles[0].id;
  secondaryMuscleId = muscles[1].id;

  const equipment = await prisma.equipment_types.findFirstOrThrow({
    orderBy: { id: "asc" },
  });
  equipmentId = equipment.id;

  prevMuscleAmTranslation = await prisma.muscle_group_translations.findUnique({
    where: {
      muscle_group_id_language: {
        muscle_group_id: primaryMuscleId,
        language: "am",
      },
    },
    select: { name: true },
  });

  prevEquipmentOmTranslation = await prisma.equipment_type_translations.findUnique({
    where: {
      equipment_type_id_language: {
        equipment_type_id: equipmentId,
        language: "om",
      },
    },
    select: { name: true },
  });
});

afterAll(async () => {
  if (createdExerciseIds.length > 0) {
    await prisma.exercise_translations.deleteMany({
      where: { exercise_id: { in: createdExerciseIds } },
    });
    await prisma.exercise_secondary_muscles.deleteMany({
      where: { exercise_id: { in: createdExerciseIds } },
    });
    await prisma.exercises.deleteMany({
      where: { id: { in: createdExerciseIds } },
    });
  }

  if (prevMuscleAmTranslation) {
    await prisma.muscle_group_translations.upsert({
      where: {
        muscle_group_id_language: {
          muscle_group_id: primaryMuscleId,
          language: "am",
        },
      },
      update: { name: prevMuscleAmTranslation.name },
      create: {
        muscle_group_id: primaryMuscleId,
        language: "am",
        name: prevMuscleAmTranslation.name,
      },
    });
  } else {
    await prisma.muscle_group_translations.deleteMany({
      where: { muscle_group_id: primaryMuscleId, language: "am" },
    });
  }

  if (prevEquipmentOmTranslation) {
    await prisma.equipment_type_translations.upsert({
      where: {
        equipment_type_id_language: {
          equipment_type_id: equipmentId,
          language: "om",
        },
      },
      update: { name: prevEquipmentOmTranslation.name },
      create: {
        equipment_type_id: equipmentId,
        language: "om",
        name: prevEquipmentOmTranslation.name,
      },
    });
  } else {
    await prisma.equipment_type_translations.deleteMany({
      where: { equipment_type_id: equipmentId, language: "om" },
    });
  }

  await prisma.refresh_tokens.deleteMany({
    where: { user_id: { in: [managerUserId, memberUserId] } },
  });
  try {
    await prisma.users.deleteMany({
      where: { id: { in: [managerUserId, memberUserId] } },
    });
  } catch {
    // audit_logs has forbid_delete and NO ACTION FK to users
  }
});

describe("Exercise Library API routes (integration)", () => {
  it("rejects unauthenticated requests with 401 across read and write endpoints", async () => {
    const res1 = await listExercisesRoute(makeRequest("/api/v1/exercises"));
    expect(res1.status).toBe(401);

    const res2 = await createExerciseRoute(
      makeRequest("/api/v1/exercises", { method: "POST", body: {} })
    );
    expect(res2.status).toBe(401);

    const res3 = await listMuscleGroupsRoute(
      makeRequest("/api/v1/muscle-groups")
    );
    expect(res3.status).toBe(401);

    const res4 = await listEquipmentTypesRoute(
      makeRequest("/api/v1/equipment-types")
    );
    expect(res4.status).toBe(401);
  });

  it("enforces exercises.manage permission (403 for member) on write and translation routes", async () => {
    const createRes = await createExerciseRoute(
      makeRequest("/api/v1/exercises", {
        method: "POST",
        token: memberToken,
        body: {
          name: `Forbidden Exercise ${suffix}`,
          primary_muscle_id: primaryMuscleId,
          equipment_id: equipmentId,
        },
      })
    );
    expect(createRes.status).toBe(403);

    const patchRes = await patchExerciseRoute(
      makeRequest("/api/v1/exercises/1", {
        method: "PATCH",
        token: memberToken,
        body: { difficulty: "advanced" },
      }),
      { params: Promise.resolve({ id: "1" }) }
    );
    expect(patchRes.status).toBe(403);

    const trExRes = await putExerciseTranslationRoute(
      makeRequest("/api/v1/exercises/1/translations/am", {
        method: "PUT",
        token: memberToken,
        body: { name: "Test" },
      }),
      { params: Promise.resolve({ id: "1", lang: "am" }) }
    );
    expect(trExRes.status).toBe(403);

    const trMuscleRes = await putMuscleGroupTranslationRoute(
      makeRequest(`/api/v1/muscle-groups/${primaryMuscleId}/translations/am`, {
        method: "PUT",
        token: memberToken,
        body: { name: "Test" },
      }),
      { params: Promise.resolve({ id: String(primaryMuscleId), lang: "am" }) }
    );
    expect(trMuscleRes.status).toBe(403);

    const trEqRes = await putEquipmentTranslationRoute(
      makeRequest(`/api/v1/equipment-types/${equipmentId}/translations/om`, {
        method: "PUT",
        token: memberToken,
        body: { name: "Test" },
      }),
      { params: Promise.resolve({ id: String(equipmentId), lang: "om" }) }
    );
    expect(trEqRes.status).toBe(403);
  });

  it("lists seeded muscle groups and equipment types for authenticated users", async () => {
    const mgRes = await listMuscleGroupsRoute(
      makeRequest("/api/v1/muscle-groups", { token: memberToken })
    );
    expect(mgRes.status).toBe(200);
    const mgJson = await mgRes.json();
    expect(mgJson.success).toBe(true);
    expect(Array.isArray(mgJson.data.muscleGroups)).toBe(true);
    expect(mgJson.data.muscleGroups.length).toBeGreaterThanOrEqual(2);

    const eqRes = await listEquipmentTypesRoute(
      makeRequest("/api/v1/equipment-types", { token: memberToken })
    );
    expect(eqRes.status).toBe(200);
    const eqJson = await eqRes.json();
    expect(eqJson.success).toBe(true);
    expect(Array.isArray(eqJson.data.equipmentTypes)).toBe(true);
    expect(eqJson.data.equipmentTypes.length).toBeGreaterThanOrEqual(1);
  });

  it("creates, retrieves, filters, updates, localizes, and deactivates an exercise with audit logs", async () => {
    const uniqueName = `Incline Cable Fly ${suffix}`;
    const createRes = await createExerciseRoute(
      makeRequest("/api/v1/exercises", {
        method: "POST",
        token: managerToken,
        body: {
          name: uniqueName,
          primary_muscle_id: primaryMuscleId,
          secondary_muscle_ids: [secondaryMuscleId],
          equipment_id: equipmentId,
          exercise_type: "strength",
          difficulty: "intermediate",
          instructions: "Keep elbows slightly bent.",
        },
      })
    );
    expect(createRes.status).toBe(201);
    const createJson = await createRes.json();
    const exerciseId = String(createJson.data.exercise.id);
    createdExerciseIds.push(BigInt(exerciseId));

    expect(createJson.data.exercise.name).toBe(uniqueName);
    expect(createJson.data.exercise.primary_muscle.id).toBe(primaryMuscleId);
    expect(createJson.data.exercise.secondary_muscles).toHaveLength(1);
    expect(createJson.data.exercise.secondary_muscles[0].id).toBe(secondaryMuscleId);
    expect(createJson.data.exercise.equipment.id).toBe(equipmentId);
    expect(createJson.data.exercise.is_active).toBe(true);

    // Case-insensitive duplicate name returns 409 Conflict
    const dupRes = await createExerciseRoute(
      makeRequest("/api/v1/exercises", {
        method: "POST",
        token: managerToken,
        body: {
          name: uniqueName.toLowerCase(),
          primary_muscle_id: primaryMuscleId,
          equipment_id: equipmentId,
        },
      })
    );
    expect(dupRes.status).toBe(409);

    // Member can read and search active exercise
    const listRes = await listExercisesRoute(
      makeRequest(`/api/v1/exercises?q=${encodeURIComponent(uniqueName)}`, {
        token: memberToken,
      })
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.data.items.some((e: { id: string }) => e.id === exerciseId)).toBe(true);

    const detailRes = await getExerciseRoute(
      makeRequest(`/api/v1/exercises/${exerciseId}`, { token: memberToken }),
      { params: Promise.resolve({ id: exerciseId }) }
    );
    expect(detailRes.status).toBe(200);
    const detailJson = await detailRes.json();
    expect(detailJson.data.exercise.id).toBe(exerciseId);

    // Upsert exercise translation (am) and verify Accept-Language localization + om fallback
    const trExRes = await putExerciseTranslationRoute(
      makeRequest(`/api/v1/exercises/${exerciseId}/translations/am`, {
        method: "PUT",
        token: managerToken,
        body: {
          name: `Amharic Fly ${suffix}`,
          instructions: "Amharic instructions",
        },
      }),
      { params: Promise.resolve({ id: exerciseId, lang: "am" }) }
    );
    expect(trExRes.status).toBe(200);

    // Upsert muscle group (am) and equipment type (om) translations
    const trMuscleRes = await putMuscleGroupTranslationRoute(
      makeRequest(`/api/v1/muscle-groups/${primaryMuscleId}/translations/am`, {
        method: "PUT",
        token: managerToken,
        body: { name: `Amharic Muscle ${suffix}` },
      }),
      { params: Promise.resolve({ id: String(primaryMuscleId), lang: "am" }) }
    );
    expect(trMuscleRes.status).toBe(200);

    const trEqRes = await putEquipmentTranslationRoute(
      makeRequest(`/api/v1/equipment-types/${equipmentId}/translations/om`, {
        method: "PUT",
        token: managerToken,
        body: { name: `Oromo Equipment ${suffix}` },
      }),
      { params: Promise.resolve({ id: String(equipmentId), lang: "om" }) }
    );
    expect(trEqRes.status).toBe(200);

    // Localized exercise fetch (am) returns translated exercise + translated primary muscle
    const amDetailRes = await getExerciseRoute(
      makeRequest(`/api/v1/exercises/${exerciseId}`, {
        token: memberToken,
        headers: { "accept-language": "am-ET,am;q=0.9" },
      }),
      { params: Promise.resolve({ id: exerciseId }) }
    );
    expect(amDetailRes.status).toBe(200);
    const amDetailJson = await amDetailRes.json();
    expect(amDetailJson.data.exercise.name).toBe(`Amharic Fly ${suffix}`);
    expect(amDetailJson.data.exercise.instructions).toBe("Amharic instructions");
    expect(amDetailJson.data.exercise.primary_muscle.name).toBe(`Amharic Muscle ${suffix}`);

    // Fallback to English when om translation for the exercise is absent, while equipment uses om
    const omDetailRes = await getExerciseRoute(
      makeRequest(`/api/v1/exercises/${exerciseId}`, {
        token: memberToken,
        headers: { "accept-language": "om" },
      }),
      { params: Promise.resolve({ id: exerciseId }) }
    );
    expect(omDetailRes.status).toBe(200);
    const omDetailJson = await omDetailRes.json();
    expect(omDetailJson.data.exercise.name).toBe(uniqueName);
    expect(omDetailJson.data.exercise.equipment.name).toBe(`Oromo Equipment ${suffix}`);

    // Update exercise and deactivate it via PATCH
    const patchRes = await patchExerciseRoute(
      makeRequest(`/api/v1/exercises/${exerciseId}`, {
        method: "PATCH",
        token: managerToken,
        body: {
          difficulty: "advanced",
          is_active: false,
        },
      }),
      { params: Promise.resolve({ id: exerciseId }) }
    );
    expect(patchRes.status).toBe(200);
    const patchJson = await patchRes.json();
    expect(patchJson.data.exercise.difficulty).toBe("advanced");
    expect(patchJson.data.exercise.is_active).toBe(false);

    // Non-manager cannot see inactive exercise in list (even with active=false) or detail (404)
    const memberInactiveListRes = await listExercisesRoute(
      makeRequest(`/api/v1/exercises?active=false&q=${encodeURIComponent(uniqueName)}`, {
        token: memberToken,
      })
    );
    expect(memberInactiveListRes.status).toBe(200);
    const memberInactiveListJson = await memberInactiveListRes.json();
    expect(memberInactiveListJson.data.items).toHaveLength(0);

    const memberInactiveDetailRes = await getExerciseRoute(
      makeRequest(`/api/v1/exercises/${exerciseId}`, { token: memberToken }),
      { params: Promise.resolve({ id: exerciseId }) }
    );
    expect(memberInactiveDetailRes.status).toBe(404);

    // Manager can filter active=false and view inactive detail
    const mgrInactiveListRes = await listExercisesRoute(
      makeRequest(`/api/v1/exercises?active=false&q=${encodeURIComponent(uniqueName)}`, {
        token: managerToken,
      })
    );
    expect(mgrInactiveListRes.status).toBe(200);
    const mgrInactiveListJson = await mgrInactiveListRes.json();
    expect(mgrInactiveListJson.data.items.some((e: { id: string }) => e.id === exerciseId)).toBe(true);

    const mgrInactiveDetailRes = await getExerciseRoute(
      makeRequest(`/api/v1/exercises/${exerciseId}`, { token: managerToken }),
      { params: Promise.resolve({ id: exerciseId }) }
    );
    expect(mgrInactiveDetailRes.status).toBe(200);

    // Audit log records created for exercise actions
    const logs = await prisma.audit_logs.findMany({
      where: {
        actor_id: managerUserId,
        entity_type: "exercise",
        entity_id: exerciseId,
      },
    });
    expect(logs.length).toBeGreaterThanOrEqual(2);
  });

  it("returns 400 for invalid IDs or unsupported translation language and 404 for missing records", async () => {
    const badIdRes = await getExerciseRoute(
      makeRequest("/api/v1/exercises/not-a-number", { token: managerToken }),
      { params: Promise.resolve({ id: "not-a-number" }) }
    );
    expect(badIdRes.status).toBe(400);

    const badLangRes = await putExerciseTranslationRoute(
      makeRequest("/api/v1/exercises/1/translations/en", {
        method: "PUT",
        token: managerToken,
        body: { name: "English Not Allowed" },
      }),
      { params: Promise.resolve({ id: "1", lang: "en" }) }
    );
    expect(badLangRes.status).toBe(400);

    const missingExRes = await getExerciseRoute(
      makeRequest("/api/v1/exercises/999999999", { token: managerToken }),
      { params: Promise.resolve({ id: "999999999" }) }
    );
    expect(missingExRes.status).toBe(404);

    const missingMuscleRes = await putMuscleGroupTranslationRoute(
      makeRequest("/api/v1/muscle-groups/32000/translations/am", {
        method: "PUT",
        token: managerToken,
        body: { name: "Missing Muscle" },
      }),
      { params: Promise.resolve({ id: "32000", lang: "am" }) }
    );
    expect(missingMuscleRes.status).toBe(404);

    const missingEqRes = await putEquipmentTranslationRoute(
      makeRequest("/api/v1/equipment-types/32000/translations/om", {
        method: "PUT",
        token: managerToken,
        body: { name: "Missing Equipment" },
      }),
      { params: Promise.resolve({ id: "32000", lang: "om" }) }
    );
    expect(missingEqRes.status).toBe(404);
  });
});
