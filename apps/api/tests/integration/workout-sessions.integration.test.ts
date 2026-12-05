import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { signAccessToken } from "@/lib/security/tokens";
import { getGymTodayDate } from "@/lib/utils/date";
import { GET as listMySessionsRoute } from "@/app/api/v1/me/workout-sessions/route";
import {
  GET as getMySessionRoute,
  PUT as upsertMySessionRoute,
} from "@/app/api/v1/me/workout-sessions/[id]/route";
import { GET as listMemberSessionsRoute } from "@/app/api/v1/members/[id]/workout-sessions/route";

const suffix = Math.floor(100000 + Math.random() * 899999);
const ownerPhone = `+251971${suffix}`;
const trainerPhone = `+251972${suffix}`;
const recPhone = `+251973${suffix}`;
const member1Phone = `+251974${suffix}`;
const member2Phone = `+251975${suffix}`;

let ownerUserId: bigint;
let trainerUserId: bigint;
let recUserId: bigint;
let member1UserId: bigint;
let member2UserId: bigint;

let ownerToken: string;
let trainerToken: string;
let recToken: string;
let member1Token: string;
let member2Token: string;

let trainerId: bigint;
let member1Id: bigint;
let member2Id: bigint;
let planId: bigint;
let day1Id: bigint;
let day2Id: bigint;
let day1Ex1Id: bigint;
let exercise1Id: bigint;
let exercise2Id: bigint;
let assignment1Id: bigint;
let trainerAssignmentId: bigint;

const createdSessionClientIds: string[] = [];

function definedIds(ids: Array<bigint | undefined>): bigint[] {
  return ids.filter((id): id is bigint => id !== undefined);
}

function makeRequest(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
): NextRequest {
  const headers = new Headers();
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
  const [ownerRole, trainerRole, recRole, memberRole] = await Promise.all([
    prisma.roles.findUniqueOrThrow({ where: { code: "owner" } }),
    prisma.roles.findUniqueOrThrow({ where: { code: "trainer" } }),
    prisma.roles.findUniqueOrThrow({ where: { code: "receptionist" } }),
    prisma.roles.findUniqueOrThrow({ where: { code: "member" } }),
  ]);

  const ownerUser = await prisma.users.create({
    data: {
      role_id: ownerRole.id,
      full_name: "WS Test Owner",
      phone: ownerPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  ownerUserId = ownerUser.id;
  const ownerSession = await prisma.refresh_tokens.create({
    data: {
      user_id: ownerUser.id,
      token_hash: `ws-owner-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  ownerToken = signAccessToken(ownerUser.id.toString(), "owner", {
    sessionId: ownerSession.id.toString(),
  }).token;

  const tUser = await prisma.users.create({
    data: {
      role_id: trainerRole.id,
      full_name: "WS Test Trainer",
      phone: trainerPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  trainerUserId = tUser.id;
  await prisma.staff_profiles.create({
    data: { user_id: tUser.id, job_title: "Coach", employment_status: "active" },
  });
  const trainer = await prisma.trainers.create({
    data: { user_id: tUser.id, is_active: true },
  });
  trainerId = trainer.id;
  const tSession = await prisma.refresh_tokens.create({
    data: {
      user_id: tUser.id,
      token_hash: `ws-trainer-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  trainerToken = signAccessToken(tUser.id.toString(), "trainer", {
    sessionId: tSession.id.toString(),
  }).token;

  const rUser = await prisma.users.create({
    data: {
      role_id: recRole.id,
      full_name: "WS Test Receptionist",
      phone: recPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  recUserId = rUser.id;
  const rSession = await prisma.refresh_tokens.create({
    data: {
      user_id: rUser.id,
      token_hash: `ws-rec-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  recToken = signAccessToken(rUser.id.toString(), "receptionist", {
    sessionId: rSession.id.toString(),
  }).token;

  const m1User = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "WS Test Member One",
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
      token_hash: `ws-m1-${Date.now()}-${suffix}`,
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
      full_name: "WS Test Member Two",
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
      token_hash: `ws-m2-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  member2Token = signAccessToken(m2User.id.toString(), "member", {
    sessionId: m2Session.id.toString(),
  }).token;

  const gymToday = getGymTodayDate();
  const ta = await prisma.member_trainer_assignments.create({
    data: {
      member_id: member1Id,
      trainer_id: trainerId,
      start_date: gymToday,
      assigned_by: ownerUserId,
    },
  });
  trainerAssignmentId = ta.id;

  const exercises = await prisma.exercises.findMany({
    where: { is_active: true },
    orderBy: { id: "asc" },
    take: 2,
  });
  expect(exercises.length).toBe(2);
  exercise1Id = exercises[0].id;
  exercise2Id = exercises[1].id;

  const plan = await prisma.workout_plans.create({
    data: {
      name: `WS Integration Plan ${suffix}`,
      goal: "strength",
      difficulty: "intermediate",
      days_per_week: 2,
      trainer_id: trainerId,
    },
  });
  planId = plan.id;

  const d1 = await prisma.workout_days.create({
    data: { plan_id: planId, weekday: 1, title: "Push Day", is_rest: false },
  });
  day1Id = d1.id;
  const d2 = await prisma.workout_days.create({
    data: { plan_id: planId, weekday: 3, title: "Pull Day", is_rest: false },
  });
  day2Id = d2.id;

  const d1Ex1 = await prisma.workout_day_exercises.create({
    data: {
      day_id: day1Id,
      exercise_id: exercise1Id,
      position: 1,
      sets: 3,
      target_reps: 10,
      target_weight_kg: 60,
      rest_seconds: 90,
    },
  });
  day1Ex1Id = d1Ex1.id;

  const assignment = await prisma.member_workout_plans.create({
    data: {
      member_id: member1Id,
      plan_id: planId,
      assigned_by: trainerId,
      start_date: gymToday,
      status: "active",
    },
  });
  assignment1Id = assignment.id;
});

afterAll(async () => {
  const memberIds = definedIds([member1Id, member2Id]);
  const staffUserIds = definedIds([trainerUserId]);
  const allUserIds = definedIds([
    ownerUserId,
    trainerUserId,
    recUserId,
    member1UserId,
    member2UserId,
  ]);

  if (createdSessionClientIds.length > 0) {
    await prisma.workout_sessions.deleteMany({
      where: { client_id: { in: createdSessionClientIds } },
    });
  }
  if (memberIds.length > 0) {
    await prisma.workout_sessions.deleteMany({
      where: { member_id: { in: memberIds } },
    });
  }
  if (assignment1Id !== undefined) {
    await prisma.member_workout_plans.deleteMany({
      where: { id: assignment1Id },
    });
  }
  if (planId !== undefined) {
    await prisma.workout_plans.deleteMany({ where: { id: planId } });
  }
  if (trainerAssignmentId !== undefined) {
    await prisma.member_trainer_assignments.deleteMany({
      where: { id: trainerAssignmentId },
    });
  }
  if (memberIds.length > 0) {
    await prisma.members.deleteMany({ where: { id: { in: memberIds } } });
  }
  if (trainerId !== undefined) {
    await prisma.trainers.deleteMany({ where: { id: trainerId } });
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
      await prisma.users.deleteMany({ where: { id: { in: allUserIds } } });
    } catch {
      // audit_logs has forbid_delete and NO ACTION FK to users
    }
  }
});

describe("Module 10 — Workout Sessions & Exercise Logging (integration)", () => {
  it("enforces authentication, member isolation, progress.read, and trainer-member scoping", async () => {
    const cid = randomUUID();
    expect(
      (await listMySessionsRoute(makeRequest("/api/v1/me/workout-sessions"))).status
    ).toBe(401);

    // Non-member cannot PUT /me/workout-sessions/{client_id}
    expect(
      (
        await upsertMySessionRoute(
          makeRequest(`/api/v1/me/workout-sessions/${cid}`, {
            method: "PUT",
            token: trainerToken,
            body: {
              started_at: "2026-11-20T06:00:00Z",
              status: "in_progress",
              exercises: [],
            },
          }),
          { params: Promise.resolve({ id: cid }) }
        )
      ).status
    ).toBe(403);

    // Receptionist without progress.read cannot list member sessions (403)
    expect(
      (
        await listMemberSessionsRoute(
          makeRequest(`/api/v1/members/${member1Id}/workout-sessions`, {
            token: recToken,
          }),
          { params: Promise.resolve({ id: member1Id.toString() }) }
        )
      ).status
    ).toBe(403);

    // Member cannot list member sessions via staff endpoint (403)
    expect(
      (
        await listMemberSessionsRoute(
          makeRequest(`/api/v1/members/${member1Id}/workout-sessions`, {
            token: member1Token,
          }),
          { params: Promise.resolve({ id: member1Id.toString() }) }
        )
      ).status
    ).toBe(403);

    // Trainer can view assigned member1 (200), but NOT unassigned member2 (403)
    expect(
      (
        await listMemberSessionsRoute(
          makeRequest(`/api/v1/members/${member1Id}/workout-sessions`, {
            token: trainerToken,
          }),
          { params: Promise.resolve({ id: member1Id.toString() }) }
        )
      ).status
    ).toBe(200);

    expect(
      (
        await listMemberSessionsRoute(
          makeRequest(`/api/v1/members/${member2Id}/workout-sessions`, {
            token: trainerToken,
          }),
          { params: Promise.resolve({ id: member2Id.toString() }) }
        )
      ).status
    ).toBe(403);

    // Owner can view any member's sessions (200)
    expect(
      (
        await listMemberSessionsRoute(
          makeRequest(`/api/v1/members/${member2Id}/workout-sessions`, {
            token: ownerToken,
          }),
          { params: Promise.resolve({ id: member2Id.toString() }) }
        )
      ).status
    ).toBe(200);
  });

  it("supports offline whole-session PUT (201 create -> 200 replace), snapshots, duration_seconds, and terminal idempotency", async () => {
    const clientId = randomUUID();
    const set1Uuid = randomUUID();
    const set2Uuid = randomUUID();
    createdSessionClientIds.push(clientId);

    // 1. First upload -> 201 Created (in_progress)
    const createRes = await upsertMySessionRoute(
      makeRequest(`/api/v1/me/workout-sessions/${clientId}`, {
        method: "PUT",
        token: member1Token,
        body: {
          assignment_id: Number(assignment1Id),
          day_id: Number(day1Id),
          session_date: "2026-11-20",
          started_at: "2026-11-20T06:00:00Z",
          status: "in_progress",
          notes: "Started warm-up",
          exercises: [
            {
              exercise_id: Number(exercise1Id),
              source_day_exercise_id: Number(day1Ex1Id),
              position: 1,
              exercise_name: "Snapshot Bench Press",
              target_sets: 3,
              target_reps: 10,
              target_weight_kg: 60,
              rest_seconds: 90,
              sets: [
                {
                  client_id: set1Uuid,
                  set_number: 1,
                  reps_done: 10,
                  weight_kg: 60,
                },
                {
                  client_id: set2Uuid,
                  set_number: 2,
                  reps_done: 8,
                  weight_kg: 62.5,
                },
              ],
            },
          ],
        },
      }),
      { params: Promise.resolve({ id: clientId }) }
    );
    expect(createRes.status).toBe(201);
    const createJson = await createRes.json();
    const sessionId = String(createJson.data.session.id);
    expect(createJson.data.session.status).toBe("in_progress");
    expect(createJson.data.session.duration_seconds).toBeNull();
    expect(createJson.data.session.exercises[0].exercise_name).toBe(
      "Snapshot Bench Press"
    );
    expect(createJson.data.session.exercises[0].sets).toHaveLength(2);

    // Member2 cannot overwrite Member1's client_id (403) or read Member1's session ID (404)
    const m2OverwriteRes = await upsertMySessionRoute(
      makeRequest(`/api/v1/me/workout-sessions/${clientId}`, {
        method: "PUT",
        token: member2Token,
        body: {
          started_at: "2026-11-20T06:00:00Z",
          status: "in_progress",
          exercises: [],
        },
      }),
      { params: Promise.resolve({ id: clientId }) }
    );
    expect(m2OverwriteRes.status).toBe(403);

    const m2ReadRes = await getMySessionRoute(
      makeRequest(`/api/v1/me/workout-sessions/${sessionId}`, {
        token: member2Token,
      }),
      { params: Promise.resolve({ id: sessionId }) }
    );
    expect(m2ReadRes.status).toBe(404);

    // 2. Repeated upload (replace sets: update set 1, remove set 2, add exercise 2, complete session) -> 200 OK
    const completeRes = await upsertMySessionRoute(
      makeRequest(`/api/v1/me/workout-sessions/${clientId}`, {
        method: "PUT",
        token: member1Token,
        body: {
          assignment_id: Number(assignment1Id),
          day_id: Number(day1Id),
          session_date: "2026-11-20",
          started_at: "2026-11-20T06:00:00Z",
          finished_at: "2026-11-20T06:48:00Z",
          status: "completed",
          notes: "Great session",
          exercises: [
            {
              exercise_id: Number(exercise1Id),
              source_day_exercise_id: Number(day1Ex1Id),
              position: 1,
              exercise_name: "Snapshot Bench Press",
              target_sets: 3,
              target_reps: 10,
              target_weight_kg: 60,
              rest_seconds: 90,
              sets: [
                {
                  client_id: set1Uuid,
                  set_number: 1,
                  reps_done: 12,
                  weight_kg: 65,
                },
              ],
            },
            {
              exercise_id: Number(exercise2Id),
              position: 2,
              exercise_name: "Accessory Exercise",
              sets: [
                {
                  client_id: randomUUID(),
                  set_number: 1,
                  reps_done: 15,
                  weight_kg: 20,
                },
              ],
            },
          ],
        },
      }),
      { params: Promise.resolve({ id: clientId }) }
    );
    expect(completeRes.status).toBe(200);
    const completeJson = await completeRes.json();
    expect(completeJson.data.session.status).toBe("completed");
    expect(completeJson.data.session.duration_seconds).toBe(2880);
    expect(completeJson.data.session.exercises).toHaveLength(2);
    expect(completeJson.data.session.exercises[0].sets).toHaveLength(1);
    expect(completeJson.data.session.exercises[0].sets[0].reps_done).toBe(12);

    // 3. Completed -> in_progress rejected (409); completed -> completed is idempotent (200)
    const reopenRes = await upsertMySessionRoute(
      makeRequest(`/api/v1/me/workout-sessions/${clientId}`, {
        method: "PUT",
        token: member1Token,
        body: {
          started_at: "2026-11-20T06:00:00Z",
          status: "in_progress",
          exercises: [],
        },
      }),
      { params: Promise.resolve({ id: clientId }) }
    );
    expect(reopenRes.status).toBe(409);

    const retryRes = await upsertMySessionRoute(
      makeRequest(`/api/v1/me/workout-sessions/${clientId}`, {
        method: "PUT",
        token: member1Token,
        body: {
          started_at: "2026-11-20T06:00:00Z",
          finished_at: "2026-11-20T06:48:00Z",
          status: "completed",
          exercises: [],
        },
      }),
      { params: Promise.resolve({ id: clientId }) }
    );
    expect(retryRes.status).toBe(200);
    // Historical exercises/sets were NOT wiped by terminal retry
    expect((await retryRes.json()).data.session.exercises).toHaveLength(2);

    // 4. Member1 can retrieve by ID and list with date filters + pagination
    const getRes = await getMySessionRoute(
      makeRequest(`/api/v1/me/workout-sessions/${sessionId}`, {
        token: member1Token,
      }),
      { params: Promise.resolve({ id: sessionId }) }
    );
    expect(getRes.status).toBe(200);

    const listRes = await listMySessionsRoute(
      makeRequest(
        "/api/v1/me/workout-sessions?from=2026-11-01&to=2026-11-30&page=1&page_size=10",
        { token: member1Token }
      )
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.data.items.some((s: { id: string }) => s.id === sessionId)).toBe(
      true
    );
    const summary = listJson.data.items.find(
      (s: { id: string }) => s.id === sessionId
    );
    expect(summary.day_title).toBe("Push Day");
    expect(summary.exercise_count).toBe(2);
    expect(summary.set_count).toBe(2);

    // Member2's list does NOT contain Member1's session
    const m2ListRes = await listMySessionsRoute(
      makeRequest("/api/v1/me/workout-sessions", { token: member2Token })
    );
    expect(m2ListRes.status).toBe(200);
    expect((await m2ListRes.json()).data.items).toHaveLength(0);

    // Audit log recorded actor_id = member1UserId
    const logs = await prisma.audit_logs.findMany({
      where: {
        actor_id: member1UserId,
        entity_type: "workout_session",
        entity_id: sessionId,
      },
    });
    expect(logs.length).toBeGreaterThanOrEqual(2);
  });

  it("handles abandoned sessions, rejects invalid references/values, and ensures concurrent client_id safety + rollback", async () => {
    const abandonedCid = randomUUID();
    createdSessionClientIds.push(abandonedCid);

    const abandonRes = await upsertMySessionRoute(
      makeRequest(`/api/v1/me/workout-sessions/${abandonedCid}`, {
        method: "PUT",
        token: member1Token,
        body: {
          started_at: "2026-11-21T07:00:00Z",
          status: "abandoned",
          notes: "Cut short",
          exercises: [],
        },
      }),
      { params: Promise.resolve({ id: abandonedCid }) }
    );
    expect(abandonRes.status).toBe(201);
    expect((await abandonRes.json()).data.session.status).toBe("abandoned");

    // Reject invalid exercise_id (400) and mismatched source_day_exercise_id -> day2Id (400)
    const badExCid = randomUUID();
    const badExRes = await upsertMySessionRoute(
      makeRequest(`/api/v1/me/workout-sessions/${badExCid}`, {
        method: "PUT",
        token: member1Token,
        body: {
          started_at: "2026-11-22T07:00:00Z",
          status: "in_progress",
          exercises: [
            {
              exercise_id: 999999999,
              position: 1,
              exercise_name: "Missing",
              sets: [],
            },
          ],
        },
      }),
      { params: Promise.resolve({ id: badExCid }) }
    );
    expect(badExRes.status).toBe(400);

    const badSourceRes = await upsertMySessionRoute(
      makeRequest(`/api/v1/me/workout-sessions/${badExCid}`, {
        method: "PUT",
        token: member1Token,
        body: {
          assignment_id: Number(assignment1Id),
          day_id: Number(day2Id),
          started_at: "2026-11-22T07:00:00Z",
          status: "in_progress",
          exercises: [
            {
              exercise_id: Number(exercise1Id),
              source_day_exercise_id: Number(day1Ex1Id),
              position: 1,
              exercise_name: "Mismatch Day",
              sets: [],
            },
          ],
        },
      }),
      { params: Promise.resolve({ id: badExCid }) }
    );
    expect(badSourceRes.status).toBe(400);

    // Ensure rolled-back session did NOT persist
    const rolledBack = await prisma.workout_sessions.findUnique({
      where: { client_id: badExCid },
    });
    expect(rolledBack).toBeNull();

    // Concurrent uploads with identical client_id create only ONE session row
    const raceCid = randomUUID();
    createdSessionClientIds.push(raceCid);
    const racePayload = {
      started_at: "2026-11-23T08:00:00Z",
      status: "in_progress",
      exercises: [
        {
          exercise_id: Number(exercise1Id),
          position: 1,
          exercise_name: "Concurrent Lift",
          sets: [
            {
              client_id: randomUUID(),
              set_number: 1,
              reps_done: 5,
              weight_kg: 100,
            },
          ],
        },
      ],
    };

    const [r1, r2] = await Promise.all([
      upsertMySessionRoute(
        makeRequest(`/api/v1/me/workout-sessions/${raceCid}`, {
          method: "PUT",
          token: member1Token,
          body: racePayload,
        }),
        { params: Promise.resolve({ id: raceCid }) }
      ),
      upsertMySessionRoute(
        makeRequest(`/api/v1/me/workout-sessions/${raceCid}`, {
          method: "PUT",
          token: member1Token,
          body: racePayload,
        }),
        { params: Promise.resolve({ id: raceCid }) }
      ),
    ]);

    expect([r1.status, r2.status].sort()).toEqual([200, 201]);
    const raceRows = await prisma.workout_sessions.findMany({
      where: { client_id: raceCid },
    });
    expect(raceRows).toHaveLength(1);
  });
});
