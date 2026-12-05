import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { signAccessToken } from "@/lib/security/tokens";
import { getGymTodayDate } from "@/lib/utils/date";
import { getGymIsoWeekday } from "@/services/workout-plans.service";
import {
  GET as listWorkoutPlansRoute,
  POST as createWorkoutPlanRoute,
} from "@/app/api/v1/workout-plans/route";
import {
  GET as getWorkoutPlanRoute,
  PUT as replaceWorkoutPlanRoute,
} from "@/app/api/v1/workout-plans/[id]/route";
import { POST as duplicateWorkoutPlanRoute } from "@/app/api/v1/workout-plans/[id]/duplicate/route";
import { POST as deactivateWorkoutPlanRoute } from "@/app/api/v1/workout-plans/[id]/deactivate/route";
import {
  GET as listAssignmentsRoute,
  POST as createAssignmentsRoute,
} from "@/app/api/v1/assignments/route";
import { PATCH as updateAssignmentRoute } from "@/app/api/v1/assignments/[id]/route";
import { POST as pauseAssignmentRoute } from "@/app/api/v1/assignments/[id]/pause/route";
import { POST as resumeAssignmentRoute } from "@/app/api/v1/assignments/[id]/resume/route";
import { POST as endAssignmentRoute } from "@/app/api/v1/assignments/[id]/end/route";
import { GET as getMyTodayWorkoutRoute } from "@/app/api/v1/me/workout/today/route";
import { GET as getMyWorkoutPlanRoute } from "@/app/api/v1/me/workout/plan/route";

const suffix = Math.floor(100000 + Math.random() * 899999);
const ownerPhone = `+251961${suffix}`;
const trainer1Phone = `+251962${suffix}`;
const trainer2Phone = `+251963${suffix}`;
const member1Phone = `+251964${suffix}`;
const member2Phone = `+251965${suffix}`;
const member3Phone = `+251966${suffix}`;

let ownerUserId: bigint;
let trainer1UserId: bigint;
let trainer2UserId: bigint;
let member1UserId: bigint;
let member2UserId: bigint;
let member3UserId: bigint;

let ownerToken: string;
let trainer1Token: string;
let member1Token: string;
let member2Token: string;

let trainer1Id: bigint;
let trainer2Id: bigint;
let member1Id: bigint;
let member2Id: bigint;
let member3Id: bigint;

let activeExercise1Id: bigint;
let activeExercise2Id: bigint;
let inactiveExerciseId: bigint;

const createdPlanIds: bigint[] = [];
const createdAssignmentIds: bigint[] = [];
const createdTrainerAssignmentIds: bigint[] = [];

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
  const [ownerRole, trainerRole, memberRole] = await Promise.all([
    prisma.roles.findUniqueOrThrow({ where: { code: "owner" } }),
    prisma.roles.findUniqueOrThrow({ where: { code: "trainer" } }),
    prisma.roles.findUniqueOrThrow({ where: { code: "member" } }),
  ]);

  const ownerUser = await prisma.users.create({
    data: {
      role_id: ownerRole.id,
      full_name: "WP Test Owner",
      phone: ownerPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  ownerUserId = ownerUser.id;
  await prisma.staff_profiles.create({
    data: { user_id: ownerUser.id, job_title: "Owner", employment_status: "active" },
  });
  const ownerSession = await prisma.refresh_tokens.create({
    data: {
      user_id: ownerUser.id,
      token_hash: `wp-owner-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  ownerToken = signAccessToken(ownerUser.id.toString(), "owner", {
    sessionId: ownerSession.id.toString(),
  }).token;

  const t1User = await prisma.users.create({
    data: {
      role_id: trainerRole.id,
      full_name: "WP Test Trainer One",
      phone: trainer1Phone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  trainer1UserId = t1User.id;
  await prisma.staff_profiles.create({
    data: { user_id: t1User.id, job_title: "Coach", employment_status: "active" },
  });
  const t1 = await prisma.trainers.create({
    data: { user_id: t1User.id, specialization: "Strength", is_active: true },
  });
  trainer1Id = t1.id;
  const t1Session = await prisma.refresh_tokens.create({
    data: {
      user_id: t1User.id,
      token_hash: `wp-t1-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  trainer1Token = signAccessToken(t1User.id.toString(), "trainer", {
    sessionId: t1Session.id.toString(),
  }).token;

  const t2User = await prisma.users.create({
    data: {
      role_id: trainerRole.id,
      full_name: "WP Test Trainer Two",
      phone: trainer2Phone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  trainer2UserId = t2User.id;
  await prisma.staff_profiles.create({
    data: { user_id: t2User.id, job_title: "Coach", employment_status: "active" },
  });
  const t2 = await prisma.trainers.create({
    data: { user_id: t2User.id, specialization: "Cardio", is_active: true },
  });
  trainer2Id = t2.id;

  const m1User = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "WP Test Member One",
      phone: member1Phone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  member1UserId = m1User.id;
  const m1 = await prisma.members.create({
    data: { user_id: m1User.id, created_by: ownerUser.id },
  });
  member1Id = m1.id;
  const m1Session = await prisma.refresh_tokens.create({
    data: {
      user_id: m1User.id,
      token_hash: `wp-m1-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  member1Token = signAccessToken(m1User.id.toString(), "member", {
    sessionId: m1Session.id.toString(),
  }).token;

  const m2User = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "WP Test Member Two",
      phone: member2Phone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  member2UserId = m2User.id;
  const m2 = await prisma.members.create({
    data: { user_id: m2User.id, created_by: ownerUser.id },
  });
  member2Id = m2.id;
  const m2Session = await prisma.refresh_tokens.create({
    data: {
      user_id: m2User.id,
      token_hash: `wp-m2-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  member2Token = signAccessToken(m2User.id.toString(), "member", {
    sessionId: m2Session.id.toString(),
  }).token;

  const m3User = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "WP Test Member Three",
      phone: member3Phone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  member3UserId = m3User.id;
  const m3 = await prisma.members.create({
    data: { user_id: m3User.id, created_by: ownerUser.id },
  });
  member3Id = m3.id;

  // Assign member1 and member2 to trainer1; leave member3 unassigned
  const gymToday = getGymTodayDate();
  const ta1 = await prisma.member_trainer_assignments.create({
    data: {
      member_id: member1Id,
      trainer_id: trainer1Id,
      start_date: gymToday,
      assigned_by: ownerUserId,
    },
  });
  const ta2 = await prisma.member_trainer_assignments.create({
    data: {
      member_id: member2Id,
      trainer_id: trainer1Id,
      start_date: gymToday,
      assigned_by: ownerUserId,
    },
  });
  createdTrainerAssignmentIds.push(ta1.id, ta2.id);

  const activeExercises = await prisma.exercises.findMany({
    where: { is_active: true },
    orderBy: { id: "asc" },
    take: 2,
  });
  expect(activeExercises.length).toBe(2);
  activeExercise1Id = activeExercises[0].id;
  activeExercise2Id = activeExercises[1].id;

  const muscle = await prisma.muscle_groups.findFirstOrThrow({ orderBy: { id: "asc" } });
  const equip = await prisma.equipment_types.findFirstOrThrow({ orderBy: { id: "asc" } });
  const inactiveEx = await prisma.exercises.create({
    data: {
      name: `WP Inactive Test Exercise ${suffix}`,
      primary_muscle_id: muscle.id,
      equipment_id: equip.id,
      exercise_type: "strength",
      difficulty: "beginner",
      is_active: false,
      created_by: ownerUserId,
    },
  });
  inactiveExerciseId = inactiveEx.id;
});

function definedIds(ids: Array<bigint | undefined>): bigint[] {
  return ids.filter((id): id is bigint => id !== undefined);
}

afterAll(async () => {
  const memberIds = definedIds([member1Id, member2Id, member3Id]);
  const trainerIds = definedIds([trainer1Id, trainer2Id]);
  const staffUserIds = definedIds([ownerUserId, trainer1UserId, trainer2UserId]);
  const allUserIds = definedIds([
    ownerUserId,
    trainer1UserId,
    trainer2UserId,
    member1UserId,
    member2UserId,
    member3UserId,
  ]);

  if (createdAssignmentIds.length > 0) {
    await prisma.member_workout_plans.deleteMany({
      where: { id: { in: createdAssignmentIds } },
    });
  }
  if (memberIds.length > 0) {
    await prisma.member_workout_plans.deleteMany({
      where: { member_id: { in: memberIds } },
    });
  }

  if (createdPlanIds.length > 0) {
    await prisma.workout_plans.deleteMany({
      where: { id: { in: createdPlanIds } },
    });
  }

  if (createdTrainerAssignmentIds.length > 0) {
    await prisma.member_trainer_assignments.deleteMany({
      where: { id: { in: createdTrainerAssignmentIds } },
    });
  }

  if (inactiveExerciseId !== undefined) {
    await prisma.exercises.deleteMany({ where: { id: inactiveExerciseId } });
  }
  if (memberIds.length > 0) {
    await prisma.members.deleteMany({
      where: { id: { in: memberIds } },
    });
  }
  if (trainerIds.length > 0) {
    await prisma.trainers.deleteMany({
      where: { id: { in: trainerIds } },
    });
  }
  if (staffUserIds.length > 0) {
    await prisma.staff_profiles.deleteMany({
      where: { user_id: { in: staffUserIds } },
    });
  }
  if (allUserIds.length > 0) {
    await prisma.refresh_tokens.deleteMany({
      where: { user_id: { in: allUserIds } },
    });
    try {
      await prisma.users.deleteMany({
        where: { id: { in: allUserIds } },
      });
    } catch {
      // audit_logs has forbid_delete and NO ACTION FK to users
    }
  }
});

describe("Module 9 — Workout Plans, Assignments & Member Workout API (integration)", () => {
  it("enforces authentication (401) and role/permission guards (403)", async () => {
    expect((await listWorkoutPlansRoute(makeRequest("/api/v1/workout-plans"))).status).toBe(401);
    expect(
      (await getMyTodayWorkoutRoute(makeRequest("/api/v1/me/workout/today"))).status
    ).toBe(401);

    expect(
      (
        await listWorkoutPlansRoute(
          makeRequest("/api/v1/workout-plans", { token: member1Token })
        )
      ).status
    ).toBe(403);

    expect(
      (
        await listAssignmentsRoute(
          makeRequest("/api/v1/assignments", { token: member1Token })
        )
      ).status
    ).toBe(403);

    // Trainers cannot call /me/workout/* (member-only)
    expect(
      (
        await getMyTodayWorkoutRoute(
          makeRequest("/api/v1/me/workout/today", { token: trainer1Token })
        )
      ).status
    ).toBe(403);
    expect(
      (
        await getMyWorkoutPlanRoute(
          makeRequest("/api/v1/me/workout/plan", { token: trainer1Token })
        )
      ).status
    ).toBe(403);
  });

  it("enforces trainer attribution policy, rejects inactive exercises, and supports plan CRUD/replace/duplicate/deactivate", async () => {
    const todayWeekday = getGymIsoWeekday();
    const otherWeekday = todayWeekday === 7 ? 1 : todayWeekday + 1;

    // Owner without trainer profile must provide trainer_id
    const missingTrainerRes = await createWorkoutPlanRoute(
      makeRequest("/api/v1/workout-plans", {
        method: "POST",
        token: ownerToken,
        body: {
          name: `Owner Missing Trainer ${suffix}`,
          goal: "strength",
          difficulty: "beginner",
          days_per_week: 1,
          days: [
            {
              weekday: todayWeekday,
              title: "Day 1",
              exercises: [
                { exercise_id: Number(activeExercise1Id), position: 1, sets: 3, target_reps: 10 },
              ],
            },
          ],
        },
      })
    );
    expect(missingTrainerRes.status).toBe(400);

    // Trainer cannot attribute to another trainer
    const spoofRes = await createWorkoutPlanRoute(
      makeRequest("/api/v1/workout-plans", {
        method: "POST",
        token: trainer1Token,
        body: {
          name: `Trainer Spoof ${suffix}`,
          goal: "strength",
          difficulty: "beginner",
          days_per_week: 1,
          trainer_id: Number(trainer2Id),
          days: [
            {
              weekday: todayWeekday,
              title: "Day 1",
              exercises: [
                { exercise_id: Number(activeExercise1Id), position: 1, sets: 3, target_reps: 10 },
              ],
            },
          ],
        },
      })
    );
    expect(spoofRes.status).toBe(403);

    // Reject inactive exercise
    const inactiveExRes = await createWorkoutPlanRoute(
      makeRequest("/api/v1/workout-plans", {
        method: "POST",
        token: trainer1Token,
        body: {
          name: `Inactive Ex Plan ${suffix}`,
          goal: "strength",
          difficulty: "beginner",
          days_per_week: 1,
          days: [
            {
              weekday: todayWeekday,
              title: "Day 1",
              exercises: [
                { exercise_id: Number(inactiveExerciseId), position: 1, sets: 3, target_reps: 10 },
              ],
            },
          ],
        },
      })
    );
    expect(inactiveExRes.status).toBe(400);

    // Owner creates plan attributed to trainer1 with training day + rest day
    const planName = `Full Body Split ${suffix}`;
    const createRes = await createWorkoutPlanRoute(
      makeRequest("/api/v1/workout-plans", {
        method: "POST",
        token: ownerToken,
        body: {
          name: planName,
          description: "Balanced split",
          goal: "muscle_building",
          difficulty: "intermediate",
          duration_weeks: 6,
          days_per_week: 1,
          trainer_id: Number(trainer1Id),
          days: [
            {
              weekday: todayWeekday,
              title: "Main Training Day",
              is_rest: false,
              exercises: [
                {
                  exercise_id: Number(activeExercise1Id),
                  position: 1,
                  sets: 3,
                  target_reps: 8,
                  target_reps_max: 12,
                  rest_seconds: 90,
                  target_weight_kg: 50,
                },
                {
                  exercise_id: Number(activeExercise2Id),
                  position: 2,
                  sets: 3,
                  target_reps: 12,
                },
              ],
            },
            {
              weekday: otherWeekday,
              title: "Recovery Day",
              is_rest: true,
              exercises: [],
            },
          ],
        },
      })
    );
    expect(createRes.status).toBe(201);
    const createJson = await createRes.json();
    const planId = String(createJson.data.plan.id);
    createdPlanIds.push(BigInt(planId));

    const originalDayId = createJson.data.plan.days.find(
      (d: { weekday: number }) => d.weekday === todayWeekday
    ).id;
    const originalEx1RowId = createJson.data.plan.days[0].exercises.find(
      (e: { exercise_id: string }) => e.exercise_id === activeExercise1Id.toString()
    ).id;

    // Duplicate plan name -> 409
    const dupNameRes = await createWorkoutPlanRoute(
      makeRequest("/api/v1/workout-plans", {
        method: "POST",
        token: trainer1Token,
        body: {
          name: planName.toLowerCase(),
          goal: "strength",
          difficulty: "beginner",
          days_per_week: 1,
          days: [
            {
              weekday: todayWeekday,
              title: "Day 1",
              exercises: [
                { exercise_id: Number(activeExercise1Id), position: 1, sets: 3, target_reps: 10 },
              ],
            },
          ],
        },
      })
    );
    expect(dupNameRes.status).toBe(409);

    // Get plan by ID & list with filters
    const getRes = await getWorkoutPlanRoute(
      makeRequest(`/api/v1/workout-plans/${planId}`, { token: trainer1Token }),
      { params: Promise.resolve({ id: planId }) }
    );
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.data.plan.days).toHaveLength(2);

    const listRes = await listWorkoutPlansRoute(
      makeRequest(`/api/v1/workout-plans?q=${encodeURIComponent(planName)}&goal=muscle_building`, {
        token: trainer1Token,
      })
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.data.items.some((p: { id: string }) => p.id === planId)).toBe(true);

    // Replace plan (PUT): swap exercise positions & verify IDs are preserved
    const replaceRes = await replaceWorkoutPlanRoute(
      makeRequest(`/api/v1/workout-plans/${planId}`, {
        method: "PUT",
        token: ownerToken,
        body: {
          name: planName,
          description: "Updated split",
          goal: "muscle_building",
          difficulty: "advanced",
          duration_weeks: 8,
          days_per_week: 1,
          trainer_id: Number(trainer1Id),
          days: [
            {
              weekday: todayWeekday,
              title: "Main Training Day Updated",
              is_rest: false,
              exercises: [
                {
                  exercise_id: Number(activeExercise2Id),
                  position: 1,
                  sets: 4,
                  target_reps: 10,
                },
                {
                  exercise_id: Number(activeExercise1Id),
                  position: 2,
                  sets: 4,
                  target_reps: 8,
                },
              ],
            },
            {
              weekday: otherWeekday,
              title: "Recovery Day",
              is_rest: true,
              exercises: [],
            },
          ],
        },
      }),
      { params: Promise.resolve({ id: planId }) }
    );
    expect(replaceRes.status).toBe(200);
    const replaceJson = await replaceRes.json();
    const updatedDay = replaceJson.data.plan.days.find(
      (d: { weekday: number }) => d.weekday === todayWeekday
    );
    expect(updatedDay.id).toBe(originalDayId);
    const preservedEx1 = updatedDay.exercises.find(
      (e: { exercise_id: string }) => e.exercise_id === activeExercise1Id.toString()
    );
    expect(preservedEx1.id).toBe(originalEx1RowId);
    expect(preservedEx1.position).toBe(2);

    // Duplicate plan
    const dupPlanRes = await duplicateWorkoutPlanRoute(
      makeRequest(`/api/v1/workout-plans/${planId}/duplicate`, {
        method: "POST",
        token: ownerToken,
      }),
      { params: Promise.resolve({ id: planId }) }
    );
    expect(dupPlanRes.status).toBe(201);
    const dupPlanJson = await dupPlanRes.json();
    const dupPlanId = String(dupPlanJson.data.plan.id);
    createdPlanIds.push(BigInt(dupPlanId));
    expect(dupPlanJson.data.plan.name).toBe(`${planName} (Copy)`);

    // Deactivate duplicate plan
    const deactRes = await deactivateWorkoutPlanRoute(
      makeRequest(`/api/v1/workout-plans/${dupPlanId}/deactivate`, {
        method: "POST",
        token: ownerToken,
      }),
      { params: Promise.resolve({ id: dupPlanId }) }
    );
    expect(deactRes.status).toBe(200);
    expect((await deactRes.json()).data.plan.is_active).toBe(false);

    // Verify audit logs recorded actual actor_id = ownerUserId
    const logs = await prisma.audit_logs.findMany({
      where: {
        actor_id: ownerUserId,
        entity_type: "workout_plan",
        entity_id: planId,
      },
    });
    expect(logs.length).toBeGreaterThanOrEqual(2);
  });

  it("handles assignments, batch rollback, concurrency, state transitions, and member /me/workout/* endpoints", async () => {
    const todayWeekday = getGymIsoWeekday();
    const gymTodayStr = getGymTodayDate().toISOString().slice(0, 10);

    // Member1 initially has no active assignment
    const emptyTodayRes = await getMyTodayWorkoutRoute(
      makeRequest("/api/v1/me/workout/today", { token: member1Token })
    );
    expect(emptyTodayRes.status).toBe(200);
    const emptyTodayJson = await emptyTodayRes.json();
    expect(emptyTodayJson.data.assignment).toBeNull();
    expect(emptyTodayJson.data.day).toBeNull();

    const emptyPlanRes = await getMyWorkoutPlanRoute(
      makeRequest("/api/v1/me/workout/plan", { token: member1Token })
    );
    expect(emptyPlanRes.status).toBe(200);
    expect((await emptyPlanRes.json()).data.assignment).toBeNull();

    // Create an active plan for assignment tests
    const planRes = await createWorkoutPlanRoute(
      makeRequest("/api/v1/workout-plans", {
        method: "POST",
        token: trainer1Token,
        body: {
          name: `Assignment Test Plan ${suffix}`,
          goal: "strength",
          difficulty: "beginner",
          days_per_week: 1,
          days: [
            {
              weekday: todayWeekday,
              title: "Today Strength",
              is_rest: false,
              exercises: [
                { exercise_id: Number(activeExercise1Id), position: 1, sets: 3, target_reps: 10 },
                { exercise_id: Number(activeExercise2Id), position: 2, sets: 3, target_reps: 12 },
              ],
            },
          ],
        },
      })
    );
    expect(planRes.status).toBe(201);
    const planId = String((await planRes.json()).data.plan.id);
    createdPlanIds.push(BigInt(planId));

    // Trainer1 cannot assign to member3 (not assigned to trainer1)
    const unownedRes = await createAssignmentsRoute(
      makeRequest("/api/v1/assignments", {
        method: "POST",
        token: trainer1Token,
        body: {
          plan_id: Number(planId),
          member_ids: [Number(member3Id)],
          start_date: gymTodayStr,
        },
      })
    );
    expect(unownedRes.status).toBe(403);

    // Assign plan to member1
    const assign1Res = await createAssignmentsRoute(
      makeRequest("/api/v1/assignments", {
        method: "POST",
        token: trainer1Token,
        body: {
          plan_id: Number(planId),
          member_ids: [Number(member1Id)],
          start_date: gymTodayStr,
        },
      })
    );
    expect(assign1Res.status).toBe(201);
    const assign1Json = await assign1Res.json();
    const assignment1Id = String(assign1Json.data.assignments[0].id);
    createdAssignmentIds.push(BigInt(assignment1Id));

    // Failed batch assignment [member1 (already active), member2 (free)] must roll back completely
    const batchFailRes = await createAssignmentsRoute(
      makeRequest("/api/v1/assignments", {
        method: "POST",
        token: trainer1Token,
        body: {
          plan_id: Number(planId),
          member_ids: [Number(member1Id), Number(member2Id)],
          start_date: gymTodayStr,
        },
      })
    );
    expect(batchFailRes.status).toBe(409);
    const batchFailJson = await batchFailRes.json();
    expect(batchFailJson.error.code).toBe("PLAN_ALREADY_ACTIVE");
    expect(batchFailJson.error.details.member_ids).toContain(member1Id.toString());

    const member2Assignments = await prisma.member_workout_plans.findMany({
      where: { member_id: member2Id },
    });
    expect(member2Assignments).toHaveLength(0);

    // Concurrent assignment attempts for member2: 1 succeeds (201), 1 fails (409 PLAN_ALREADY_ACTIVE)
    const [c1, c2] = await Promise.all([
      createAssignmentsRoute(
        makeRequest("/api/v1/assignments", {
          method: "POST",
          token: trainer1Token,
          body: {
            plan_id: Number(planId),
            member_ids: [Number(member2Id)],
            start_date: gymTodayStr,
          },
        })
      ),
      createAssignmentsRoute(
        makeRequest("/api/v1/assignments", {
          method: "POST",
          token: trainer1Token,
          body: {
            plan_id: Number(planId),
            member_ids: [Number(member2Id)],
            start_date: gymTodayStr,
          },
        })
      ),
    ]);
    const statuses = [c1.status, c2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const member2ActiveAfterRace = await prisma.member_workout_plans.findMany({
      where: { member_id: member2Id, status: "active" },
    });
    expect(member2ActiveAfterRace).toHaveLength(1);
    createdAssignmentIds.push(member2ActiveAfterRace[0].id);

    // Member1 can view today's workout & full plan in order; Member2 has their own
    const myTodayRes = await getMyTodayWorkoutRoute(
      makeRequest("/api/v1/me/workout/today", { token: member1Token })
    );
    expect(myTodayRes.status).toBe(200);
    const myTodayJson = await myTodayRes.json();
    expect(myTodayJson.data.assignment.id).toBe(assignment1Id);
    expect(myTodayJson.data.is_rest).toBe(false);
    expect(myTodayJson.data.day.exercises.map((e: { position: number }) => e.position)).toEqual([
      1,
      2,
    ]);

    const myPlanRes = await getMyWorkoutPlanRoute(
      makeRequest("/api/v1/me/workout/plan", { token: member1Token })
    );
    expect(myPlanRes.status).toBe(200);
    const myPlanJson = await myPlanRes.json();
    expect(myPlanJson.data.plan.id).toBe(planId);

    const m2PlanRes = await getMyWorkoutPlanRoute(
      makeRequest("/api/v1/me/workout/plan", { token: member2Token })
    );
    expect(m2PlanRes.status).toBe(200);
    expect((await m2PlanRes.json()).data.assignment.member.id).toBe(member2Id.toString());

    // Pause -> invalid double pause (409) -> update dates -> resume -> end -> ended modification rejected (409)
    const pauseRes = await pauseAssignmentRoute(
      makeRequest(`/api/v1/assignments/${assignment1Id}/pause`, {
        method: "POST",
        token: trainer1Token,
      }),
      { params: Promise.resolve({ id: assignment1Id }) }
    );
    expect(pauseRes.status).toBe(200);
    expect((await pauseRes.json()).data.assignment.status).toBe("paused");

    const doublePauseRes = await pauseAssignmentRoute(
      makeRequest(`/api/v1/assignments/${assignment1Id}/pause`, {
        method: "POST",
        token: trainer1Token,
      }),
      { params: Promise.resolve({ id: assignment1Id }) }
    );
    expect(doublePauseRes.status).toBe(409);

    const patchDatesRes = await updateAssignmentRoute(
      makeRequest(`/api/v1/assignments/${assignment1Id}`, {
        method: "PATCH",
        token: trainer1Token,
        body: { end_date: "2027-12-31" },
      }),
      { params: Promise.resolve({ id: assignment1Id }) }
    );
    expect(patchDatesRes.status).toBe(200);

    // Concurrent resume attempts on assignment1Id: 1 succeeds (200), 1 gets 409
    const [r1, r2] = await Promise.all([
      resumeAssignmentRoute(
        makeRequest(`/api/v1/assignments/${assignment1Id}/resume`, {
          method: "POST",
          token: trainer1Token,
        }),
        { params: Promise.resolve({ id: assignment1Id }) }
      ),
      resumeAssignmentRoute(
        makeRequest(`/api/v1/assignments/${assignment1Id}/resume`, {
          method: "POST",
          token: trainer1Token,
        }),
        { params: Promise.resolve({ id: assignment1Id }) }
      ),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);

    const endRes = await endAssignmentRoute(
      makeRequest(`/api/v1/assignments/${assignment1Id}/end`, {
        method: "POST",
        token: trainer1Token,
        body: { end_reason: "Completed phase" },
      }),
      { params: Promise.resolve({ id: assignment1Id }) }
    );
    expect(endRes.status).toBe(200);
    expect((await endRes.json()).data.assignment.status).toBe("ended");

    const editEndedRes = await updateAssignmentRoute(
      makeRequest(`/api/v1/assignments/${assignment1Id}`, {
        method: "PATCH",
        token: trainer1Token,
        body: { end_date: null },
      }),
      { params: Promise.resolve({ id: assignment1Id }) }
    );
    expect(editEndedRes.status).toBe(409);

    // Re-assigning member1 preserves ended assignment history + creates new active row
    const reassignRes = await createAssignmentsRoute(
      makeRequest("/api/v1/assignments", {
        method: "POST",
        token: trainer1Token,
        body: {
          plan_id: Number(planId),
          member_ids: [Number(member1Id)],
          start_date: gymTodayStr,
        },
      })
    );
    expect(reassignRes.status).toBe(201);
    const historyRows = await prisma.member_workout_plans.findMany({
      where: { member_id: member1Id },
    });
    expect(historyRows).toHaveLength(2);
  });
});
