import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { signAccessToken } from "@/lib/security/tokens";
import { addDaysToDate, formatDateOnly, getGymTodayDate } from "@/lib/utils/date";
import { GET as listMyMeasurementsRoute } from "@/app/api/v1/me/progress/measurements/route";
import { GET as getMyStrengthRoute } from "@/app/api/v1/me/progress/strength/route";
import { GET as getMyConsistencyRoute } from "@/app/api/v1/me/progress/consistency/route";
import {
  GET as listMemberMeasurementsRoute,
  POST as addMemberMeasurementRoute,
} from "@/app/api/v1/members/[id]/measurements/route";
import { GET as getMemberStrengthRoute } from "@/app/api/v1/members/[id]/progress/strength/route";
import {
  GET as listMemberAssessmentsRoute,
  POST as addMemberAssessmentRoute,
} from "@/app/api/v1/members/[id]/assessments/route";

const suffix = Math.floor(100000 + Math.random() * 899999);
const ownerPhone = `+251981${suffix}`;
const adminPhone = `+251982${suffix}`;
const trainer1Phone = `+251983${suffix}`;
const trainer2Phone = `+251984${suffix}`;
const member1Phone = `+251985${suffix}`;
const member2Phone = `+251986${suffix}`;
const inactiveMemberPhone = `+251987${suffix}`;

let ownerUserId: bigint;
let adminUserId: bigint;
let trainer1UserId: bigint;
let trainer2UserId: bigint;
let member1UserId: bigint;
let member2UserId: bigint;
let inactiveMemberUserId: bigint;

let ownerToken: string;
let adminToken: string;
let trainer1Token: string;
let member1Token: string;
let member2Token: string;
let inactiveMemberToken: string;

let trainer1Id: bigint;
let trainer2Id: bigint;
let member1Id: bigint;
let member2Id: bigint;
let inactiveMemberId: bigint;
let trainerAssignmentId: bigint;
let exerciseId: bigint;
let planId: bigint;
let assignmentId: bigint;

const createdSessionIds: bigint[] = [];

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
  const [ownerRole, adminRole, trainerRole, memberRole] = await Promise.all([
    prisma.roles.findUniqueOrThrow({ where: { code: "owner" } }),
    prisma.roles.findUniqueOrThrow({ where: { code: "admin" } }),
    prisma.roles.findUniqueOrThrow({ where: { code: "trainer" } }),
    prisma.roles.findUniqueOrThrow({ where: { code: "member" } }),
  ]);

  const ownerUser = await prisma.users.create({
    data: {
      role_id: ownerRole.id,
      full_name: "PR Test Owner",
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
      token_hash: `pr-owner-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  ownerToken = signAccessToken(ownerUser.id.toString(), "owner", {
    sessionId: ownerSession.id.toString(),
  }).token;

  const adminUser = await prisma.users.create({
    data: {
      role_id: adminRole.id,
      full_name: "PR Test Admin",
      phone: adminPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  adminUserId = adminUser.id;
  const adminSession = await prisma.refresh_tokens.create({
    data: {
      user_id: adminUser.id,
      token_hash: `pr-admin-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  adminToken = signAccessToken(adminUser.id.toString(), "admin", {
    sessionId: adminSession.id.toString(),
  }).token;

  const t1User = await prisma.users.create({
    data: {
      role_id: trainerRole.id,
      full_name: "PR Test Trainer One",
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
    data: { user_id: t1User.id, is_active: true },
  });
  trainer1Id = t1.id;
  const t1Session = await prisma.refresh_tokens.create({
    data: {
      user_id: t1User.id,
      token_hash: `pr-t1-${Date.now()}-${suffix}`,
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
      full_name: "PR Test Trainer Two",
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
    data: { user_id: t2User.id, is_active: true },
  });
  trainer2Id = t2.id;

  const m1User = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "PR Test Member One",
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
      token_hash: `pr-m1-${Date.now()}-${suffix}`,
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
      full_name: "PR Test Member Two",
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
      token_hash: `pr-m2-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  member2Token = signAccessToken(m2User.id.toString(), "member", {
    sessionId: m2Session.id.toString(),
  }).token;

  const mInactUser = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "PR Test Inactive Member",
      phone: inactiveMemberPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  inactiveMemberUserId = mInactUser.id;
  const mInact = await prisma.members.create({
    data: {
      user_id: mInactUser.id,
      manual_status: "inactive",
      manual_status_reason: "Left gym",
      created_by: ownerUser.id,
    },
  });
  inactiveMemberId = mInact.id;
  const mInactSession = await prisma.refresh_tokens.create({
    data: {
      user_id: mInactUser.id,
      token_hash: `pr-inact-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  inactiveMemberToken = signAccessToken(mInactUser.id.toString(), "member", {
    sessionId: mInactSession.id.toString(),
  }).token;

  const gymToday = getGymTodayDate();
  const ta = await prisma.member_trainer_assignments.create({
    data: {
      member_id: member1Id,
      trainer_id: trainer1Id,
      start_date: gymToday,
      assigned_by: ownerUserId,
    },
  });
  trainerAssignmentId = ta.id;

  const ex = await prisma.exercises.findFirstOrThrow({
    where: { is_active: true },
    orderBy: { id: "asc" },
  });
  exerciseId = ex.id;
});

afterAll(async () => {
  const memberIds = definedIds([member1Id, member2Id, inactiveMemberId]);
  const trainerIds = definedIds([trainer1Id, trainer2Id]);
  const staffUserIds = definedIds([trainer1UserId, trainer2UserId]);
  const allUserIds = definedIds([
    ownerUserId,
    adminUserId,
    trainer1UserId,
    trainer2UserId,
    member1UserId,
    member2UserId,
    inactiveMemberUserId,
  ]);

  if (createdSessionIds.length > 0) {
    await prisma.workout_sessions.deleteMany({
      where: { id: { in: createdSessionIds } },
    });
  }
  if (assignmentId !== undefined) {
    await prisma.member_workout_plans.deleteMany({ where: { id: assignmentId } });
  }
  if (planId !== undefined) {
    await prisma.workout_plans.deleteMany({ where: { id: planId } });
  }
  if (memberIds.length > 0) {
    await prisma.fitness_assessments.deleteMany({
      where: { member_id: { in: memberIds } },
    });
    await prisma.body_measurements.deleteMany({
      where: { member_id: { in: memberIds } },
    });
  }
  if (trainerAssignmentId !== undefined) {
    await prisma.member_trainer_assignments.deleteMany({
      where: { id: trainerAssignmentId },
    });
  }
  if (memberIds.length > 0) {
    await prisma.members.deleteMany({ where: { id: { in: memberIds } } });
  }
  if (trainerIds.length > 0) {
    await prisma.trainers.deleteMany({ where: { id: { in: trainerIds } } });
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

describe("Module 11 — Fitness Assessments & Progress Tracking (integration)", () => {
  it("enforces RBAC, trainer assigned-member scope, inactive member rules, and ID validation", async () => {
    // Unauthenticated
    expect(
      (await listMyMeasurementsRoute(makeRequest("/api/v1/me/progress/measurements"))).status
    ).toBe(401);

    // Non-member blocked from /me/progress/* (403)
    expect(
      (
        await getMyConsistencyRoute(
          makeRequest("/api/v1/me/progress/consistency", { token: trainer1Token })
        )
      ).status
    ).toBe(403);

    // Inactive member blocked from /me/progress/* (403)
    expect(
      (
        await listMyMeasurementsRoute(
          makeRequest("/api/v1/me/progress/measurements", {
            token: inactiveMemberToken,
          })
        )
      ).status
    ).toBe(403);

    // Member blocked from staff progress endpoints (403)
    expect(
      (
        await listMemberAssessmentsRoute(
          makeRequest(`/api/v1/members/${member1Id}/assessments`, {
            token: member1Token,
          }),
          { params: Promise.resolve({ id: member1Id.toString() }) }
        )
      ).status
    ).toBe(403);

    // Admin has progress.read (200) but NOT progress.write (403)
    expect(
      (
        await listMemberMeasurementsRoute(
          makeRequest(`/api/v1/members/${member1Id}/measurements`, {
            token: adminToken,
          }),
          { params: Promise.resolve({ id: member1Id.toString() }) }
        )
      ).status
    ).toBe(200);

    expect(
      (
        await addMemberMeasurementRoute(
          makeRequest(`/api/v1/members/${member1Id}/measurements`, {
            method: "POST",
            token: adminToken,
            body: { weight_kg: 75 },
          }),
          { params: Promise.resolve({ id: member1Id.toString() }) }
        )
      ).status
    ).toBe(403);

    // Trainer1 cannot read/write unassigned member2 (403)
    expect(
      (
        await listMemberAssessmentsRoute(
          makeRequest(`/api/v1/members/${member2Id}/assessments`, {
            token: trainer1Token,
          }),
          { params: Promise.resolve({ id: member2Id.toString() }) }
        )
      ).status
    ).toBe(403);

    // Owner cannot record measurement/assessment for inactive member (400), but can read history (200)
    expect(
      (
        await addMemberMeasurementRoute(
          makeRequest(`/api/v1/members/${inactiveMemberId}/measurements`, {
            method: "POST",
            token: ownerToken,
            body: { weight_kg: 70 },
          }),
          { params: Promise.resolve({ id: inactiveMemberId.toString() }) }
        )
      ).status
    ).toBe(400);

    expect(
      (
        await listMemberMeasurementsRoute(
          makeRequest(`/api/v1/members/${inactiveMemberId}/measurements`, {
            token: ownerToken,
          }),
          { params: Promise.resolve({ id: inactiveMemberId.toString() }) }
        )
      ).status
    ).toBe(200);

    // Invalid ID (400) & missing member (404)
    expect(
      (
        await listMemberMeasurementsRoute(
          makeRequest("/api/v1/members/not-an-id/measurements", {
            token: ownerToken,
          }),
          { params: Promise.resolve({ id: "not-an-id" }) }
        )
      ).status
    ).toBe(400);

    expect(
      (
        await listMemberAssessmentsRoute(
          makeRequest("/api/v1/members/999999999/assessments", {
            token: ownerToken,
          }),
          { params: Promise.resolve({ id: "999999999" }) }
        )
      ).status
    ).toBe(404);
  });

  it("creates and lists body measurements and fitness assessments with trainer attribution and audit logs", async () => {
    // Reject empty measurement payload (400)
    const emptyMeasRes = await addMemberMeasurementRoute(
      makeRequest(`/api/v1/members/${member1Id}/measurements`, {
        method: "POST",
        token: trainer1Token,
        body: { notes: "No metrics" },
      }),
      { params: Promise.resolve({ id: member1Id.toString() }) }
    );
    expect(emptyMeasRes.status).toBe(400);

    // Trainer1 records two measurements for assigned member1
    const m1Res = await addMemberMeasurementRoute(
      makeRequest(`/api/v1/members/${member1Id}/measurements`, {
        method: "POST",
        token: trainer1Token,
        body: {
          measured_on: "2026-11-15",
          weight_kg: 78.2,
          body_fat_pct: 18.5,
          notes: "Baseline",
        },
      }),
      { params: Promise.resolve({ id: member1Id.toString() }) }
    );
    expect(m1Res.status).toBe(201);
    const m1Json = await m1Res.json();
    expect(m1Json.data.measurement.weight_kg).toBe(78.2);
    expect(m1Json.data.measurement.recorded_by.id).toBe(trainer1UserId.toString());

    const m2Res = await addMemberMeasurementRoute(
      makeRequest(`/api/v1/members/${member1Id}/measurements`, {
        method: "POST",
        token: ownerToken,
        body: {
          measured_on: "2026-12-01",
          weight_kg: 76.8,
        },
      }),
      { params: Promise.resolve({ id: member1Id.toString() }) }
    );
    expect(m2Res.status).toBe(201);

    // Member1 sees own measurements ordered measured_on DESC; Member2 sees none
    const myMeasRes = await listMyMeasurementsRoute(
      makeRequest("/api/v1/me/progress/measurements", { token: member1Token })
    );
    expect(myMeasRes.status).toBe(200);
    const myMeasJson = await myMeasRes.json();
    expect(myMeasJson.data.measurements.map((m: { measured_on: string }) => m.measured_on)).toEqual([
      "2026-12-01",
      "2026-11-15",
    ]);

    const m2MeasRes = await listMyMeasurementsRoute(
      makeRequest("/api/v1/me/progress/measurements", { token: member2Token })
    );
    expect((await m2MeasRes.json()).data.measurements).toHaveLength(0);

    // Trainer1 cannot spoof trainer2_id on assessment (403)
    const spoofAssessRes = await addMemberAssessmentRoute(
      makeRequest(`/api/v1/members/${member1Id}/assessments`, {
        method: "POST",
        token: trainer1Token,
        body: {
          summary: "Spoof attempt",
          trainer_id: Number(trainer2Id),
        },
      }),
      { params: Promise.resolve({ id: member1Id.toString() }) }
    );
    expect(spoofAssessRes.status).toBe(403);

    // Owner without trainer profile must provide trainer_id (400)
    const ownerNoTrainerRes = await addMemberAssessmentRoute(
      makeRequest(`/api/v1/members/${member1Id}/assessments`, {
        method: "POST",
        token: ownerToken,
        body: { summary: "Missing trainer" },
      }),
      { params: Promise.resolve({ id: member1Id.toString() }) }
    );
    expect(ownerNoTrainerRes.status).toBe(400);

    // Owner creates assessment with trainer1Id -> 201, audit_logs actor_id = ownerUserId
    const assessRes = await addMemberAssessmentRoute(
      makeRequest(`/api/v1/members/${member1Id}/assessments`, {
        method: "POST",
        token: ownerToken,
        body: {
          assessed_on: "2026-12-01",
          summary: "Strong posterior chain progress",
          goals: "Build overhead press",
          trainer_id: Number(trainer1Id),
        },
      }),
      { params: Promise.resolve({ id: member1Id.toString() }) }
    );
    expect(assessRes.status).toBe(201);
    const assessJson = await assessRes.json();
    const assessmentId = String(assessJson.data.assessment.id);
    expect(assessJson.data.assessment.trainer.id).toBe(trainer1Id.toString());

    const listAssessRes = await listMemberAssessmentsRoute(
      makeRequest(`/api/v1/members/${member1Id}/assessments`, {
        token: trainer1Token,
      }),
      { params: Promise.resolve({ id: member1Id.toString() }) }
    );
    expect(listAssessRes.status).toBe(200);
    expect((await listAssessRes.json()).data.assessments).toHaveLength(1);

    const logs = await prisma.audit_logs.findMany({
      where: {
        actor_id: ownerUserId,
        entity_type: "fitness_assessment",
        entity_id: assessmentId,
      },
    });
    expect(logs).toHaveLength(1);
  });

  it("queries v_strength_progress and computes 12-week consistency + missed_days_last_30 accurately", async () => {
    const gymToday = getGymTodayDate();
    const fiveDaysAgo = addDaysToDate(gymToday, -5);
    const twoDaysAgo = addDaysToDate(gymToday, -2);

    // Before any active assignment, consistency returns missed_days_last_30 = 0
    const emptyConsRes = await getMyConsistencyRoute(
      makeRequest("/api/v1/me/progress/consistency", { token: member1Token })
    );
    expect(emptyConsRes.status).toBe(200);
    const emptyConsJson = await emptyConsRes.json();
    expect(emptyConsJson.data.weekly).toHaveLength(12);
    expect(emptyConsJson.data.missed_days_last_30).toBe(0);

    // Create a plan with 1 scheduled training weekday (today's weekday) and 1 rest weekday
    const utcDay = gymToday.getUTCDay();
    const todayIso = utcDay === 0 ? 7 : utcDay;
    const restIso = todayIso === 7 ? 1 : todayIso + 1;

    const plan = await prisma.workout_plans.create({
      data: {
        name: `PR Consistency Plan ${suffix}`,
        goal: "strength",
        difficulty: "beginner",
        days_per_week: 1,
        trainer_id: trainer1Id,
      },
    });
    planId = plan.id;

    await prisma.workout_days.createMany({
      data: [
        { plan_id: planId, weekday: todayIso, title: "Scheduled Day", is_rest: false },
        { plan_id: planId, weekday: restIso, title: "Rest Day", is_rest: true },
      ],
    });

    // Assign starting 10 days ago (so todayIso occurred twice: 7 days ago and today; no sessions on those 2 days => 2 missed)
    const tenDaysAgo = addDaysToDate(gymToday, -10);
    const assignment = await prisma.member_workout_plans.create({
      data: {
        member_id: member1Id,
        plan_id: planId,
        assigned_by: trainer1Id,
        start_date: tenDaysAgo,
        status: "active",
      },
    });
    assignmentId = assignment.id;

    // Create two completed workout sessions on fiveDaysAgo and twoDaysAgo (neither is todayIso, so 2 scheduled days remain missed)
    const s1 = await prisma.workout_sessions.create({
      data: {
        client_id: randomUUID(),
        member_id: member1Id,
        session_date: fiveDaysAgo,
        started_at: new Date(fiveDaysAgo.getTime() + 3_600_000),
        finished_at: new Date(fiveDaysAgo.getTime() + 7_200_000),
        status: "completed",
      },
    });
    createdSessionIds.push(s1.id);
    const wl1 = await prisma.workout_logs.create({
      data: {
        session_id: s1.id,
        exercise_id: exerciseId,
        position: 1,
        exercise_name: "Lift",
      },
    });
    await prisma.set_logs.createMany({
      data: [
        { workout_log_id: wl1.id, set_number: 1, reps_done: 10, weight_kg: 50, is_completed: true },
        { workout_log_id: wl1.id, set_number: 2, reps_done: 8, weight_kg: 60, is_completed: true },
        { workout_log_id: wl1.id, set_number: 3, reps_done: 5, weight_kg: 80, is_completed: false }, // excluded by v_strength_progress
      ],
    });

    const s2 = await prisma.workout_sessions.create({
      data: {
        client_id: randomUUID(),
        member_id: member1Id,
        session_date: twoDaysAgo,
        started_at: new Date(twoDaysAgo.getTime() + 3_600_000),
        finished_at: new Date(twoDaysAgo.getTime() + 7_200_000),
        status: "completed",
      },
    });
    createdSessionIds.push(s2.id);
    const wl2 = await prisma.workout_logs.create({
      data: {
        session_id: s2.id,
        exercise_id: exerciseId,
        position: 1,
        exercise_name: "Lift",
      },
    });
    await prisma.set_logs.create({
      data: { workout_log_id: wl2.id, set_number: 1, reps_done: 6, weight_kg: 70, is_completed: true },
    });

    // Check /me/progress/strength (both dates) and date-filtered /members/[id]/progress/strength
    const myStrRes = await getMyStrengthRoute(
      makeRequest(`/api/v1/me/progress/strength?exercise_id=${exerciseId}`, {
        token: member1Token,
      })
    );
    expect(myStrRes.status).toBe(200);
    const myStrJson = await myStrRes.json();
    expect(myStrJson.data.points).toEqual([
      {
        session_date: formatDateOnly(fiveDaysAgo),
        best_weight_kg: 60,
        total_reps: 18,
        sets_done: 2,
      },
      {
        session_date: formatDateOnly(twoDaysAgo),
        best_weight_kg: 70,
        total_reps: 6,
        sets_done: 1,
      },
    ]);

    const filteredStrRes = await getMemberStrengthRoute(
      makeRequest(
        `/api/v1/members/${member1Id}/progress/strength?exercise_id=${exerciseId}&from=${formatDateOnly(twoDaysAgo)}`,
        { token: trainer1Token }
      ),
      { params: Promise.resolve({ id: member1Id.toString() }) }
    );
    expect(filteredStrRes.status).toBe(200);
    expect((await filteredStrRes.json()).data.points).toHaveLength(1);

    // Check /me/progress/consistency
    const consRes = await getMyConsistencyRoute(
      makeRequest("/api/v1/me/progress/consistency", { token: member1Token })
    );
    expect(consRes.status).toBe(200);
    const consJson = await consRes.json();
    expect(consJson.data.total_completed).toBe(2);
    expect(consJson.data.last_workout_date).toBe(formatDateOnly(twoDaysAgo));
    expect(consJson.data.missed_days_last_30).toBe(2);
  });
});
