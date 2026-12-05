import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { signAccessToken } from "@/lib/security/tokens";
import { addDaysToDate, formatDateOnly, getGymTodayDate } from "@/lib/utils/date";
import { GET as trainerDashboardRoute } from "@/app/api/v1/trainer/dashboard/route";

const suffix = Math.floor(100000 + Math.random() * 899999);
const ownerPhone = `+251921${suffix}`;
const recPhone = `+251922${suffix}`;
const trainerAPhone = `+251923${suffix}`;
const trainerBPhone = `+251924${suffix}`;
const inactiveTrainerPhone = `+251925${suffix}`;

const mPhones = [
  `+251926${suffix}`,
  `+251927${suffix}`,
  `+251928${suffix}`,
  `+251929${suffix}`,
  `+251920${suffix}`,
];

let ownerUserId: bigint;
let recUserId: bigint;
let trainerAUserId: bigint;
let trainerBUserId: bigint;
let inactiveTrainerUserId: bigint;
const memberUserIds: bigint[] = [];

let ownerToken: string;
let recToken: string;
let trainerAToken: string;
let trainerBToken: string;
let inactiveTrainerToken: string;

let trainerAId: bigint;
let trainerBId: bigint;
let inactiveTrainerId: bigint;
const memberIds: bigint[] = [];
let planId: bigint;
const trainerAssignmentIds: bigint[] = [];
const planAssignmentIds: bigint[] = [];
const sessionIds: bigint[] = [];

function definedIds(ids: Array<bigint | undefined>): bigint[] {
  return ids.filter((id): id is bigint => id !== undefined);
}

function makeRequest(token?: string): NextRequest {
  const headers = new Headers();
  if (token) {
    headers.set("authorization", `Bearer ${token}`);
  }
  return new NextRequest("http://localhost:3000/api/v1/trainer/dashboard", {
    method: "GET",
    headers,
  });
}

beforeAll(async () => {
  const [ownerRole, recRole, trainerRole, memberRole] = await Promise.all([
    prisma.roles.findUniqueOrThrow({ where: { code: "owner" } }),
    prisma.roles.findUniqueOrThrow({ where: { code: "receptionist" } }),
    prisma.roles.findUniqueOrThrow({ where: { code: "trainer" } }),
    prisma.roles.findUniqueOrThrow({ where: { code: "member" } }),
  ]);

  const ownerUser = await prisma.users.create({
    data: {
      role_id: ownerRole.id,
      full_name: "TD Test Owner",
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
      token_hash: `td-owner-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  ownerToken = signAccessToken(ownerUser.id.toString(), "owner", {
    sessionId: ownerSession.id.toString(),
  }).token;

  const recUser = await prisma.users.create({
    data: {
      role_id: recRole.id,
      full_name: "TD Test Rec",
      phone: recPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  recUserId = recUser.id;
  const recSession = await prisma.refresh_tokens.create({
    data: {
      user_id: recUser.id,
      token_hash: `td-rec-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  recToken = signAccessToken(recUser.id.toString(), "receptionist", {
    sessionId: recSession.id.toString(),
  }).token;

  const tAUser = await prisma.users.create({
    data: {
      role_id: trainerRole.id,
      full_name: "TD Trainer A",
      phone: trainerAPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  trainerAUserId = tAUser.id;
  await prisma.staff_profiles.create({
    data: { user_id: tAUser.id, employment_status: "active" },
  });
  const tA = await prisma.trainers.create({
    data: { user_id: tAUser.id, is_active: true },
  });
  trainerAId = tA.id;
  const tASession = await prisma.refresh_tokens.create({
    data: {
      user_id: tAUser.id,
      token_hash: `td-tA-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  trainerAToken = signAccessToken(tAUser.id.toString(), "trainer", {
    sessionId: tASession.id.toString(),
  }).token;

  const tBUser = await prisma.users.create({
    data: {
      role_id: trainerRole.id,
      full_name: "TD Trainer B",
      phone: trainerBPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  trainerBUserId = tBUser.id;
  await prisma.staff_profiles.create({
    data: { user_id: tBUser.id, employment_status: "active" },
  });
  const tB = await prisma.trainers.create({
    data: { user_id: tBUser.id, is_active: true },
  });
  trainerBId = tB.id;
  const tBSession = await prisma.refresh_tokens.create({
    data: {
      user_id: tBUser.id,
      token_hash: `td-tB-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  trainerBToken = signAccessToken(tBUser.id.toString(), "trainer", {
    sessionId: tBSession.id.toString(),
  }).token;

  const tInactUser = await prisma.users.create({
    data: {
      role_id: trainerRole.id,
      full_name: "TD Inactive Trainer",
      phone: inactiveTrainerPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  inactiveTrainerUserId = tInactUser.id;
  await prisma.staff_profiles.create({
    data: { user_id: tInactUser.id, employment_status: "active" },
  });
  const tInact = await prisma.trainers.create({
    data: { user_id: tInactUser.id, is_active: false },
  });
  inactiveTrainerId = tInact.id;
  const tInactSession = await prisma.refresh_tokens.create({
    data: {
      user_id: tInactUser.id,
      token_hash: `td-tInact-${Date.now()}-${suffix}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  inactiveTrainerToken = signAccessToken(tInactUser.id.toString(), "trainer", {
    sessionId: tInactSession.id.toString(),
  }).token;

  for (let i = 0; i < mPhones.length; i++) {
    const mu = await prisma.users.create({
      data: {
        role_id: memberRole.id,
        full_name: `TD Member ${i + 1}`,
        phone: mPhones[i],
        status: "active",
        activated_at: new Date(),
        password_hash: "test-placeholder-hash",
      },
    });
    memberUserIds.push(mu.id);
    const m = await prisma.members.create({
      data: { user_id: mu.id, created_by: ownerUser.id },
    });
    memberIds.push(m.id);
  }

  const plan = await prisma.workout_plans.create({
    data: {
      name: `TD Plan ${suffix}`,
      goal: "strength",
      difficulty: "beginner",
      days_per_week: 3,
      trainer_id: trainerAId,
    },
  });
  planId = plan.id;
});

afterAll(async () => {
  const allUsers = definedIds([
    ownerUserId,
    recUserId,
    trainerAUserId,
    trainerBUserId,
    inactiveTrainerUserId,
    ...memberUserIds,
  ]);
  const staffUsers = definedIds([trainerAUserId, trainerBUserId, inactiveTrainerUserId]);
  const trainers = definedIds([trainerAId, trainerBId, inactiveTrainerId]);

  if (sessionIds.length > 0) {
    await prisma.workout_sessions.deleteMany({ where: { id: { in: sessionIds } } });
  }
  if (planAssignmentIds.length > 0) {
    await prisma.member_workout_plans.deleteMany({
      where: { id: { in: planAssignmentIds } },
    });
  }
  if (planId !== undefined) {
    await prisma.workout_plans.deleteMany({ where: { id: planId } });
  }
  if (trainerAssignmentIds.length > 0) {
    await prisma.member_trainer_assignments.deleteMany({
      where: { id: { in: trainerAssignmentIds } },
    });
  }
  if (memberIds.length > 0) {
    await prisma.members.deleteMany({ where: { id: { in: memberIds } } });
  }
  if (trainers.length > 0) {
    await prisma.trainers.deleteMany({ where: { id: { in: trainers } } });
  }
  if (staffUsers.length > 0) {
    await prisma.staff_profiles.deleteMany({
      where: { user_id: { in: staffUsers } },
    });
  }
  if (allUsers.length > 0) {
    await prisma.refresh_tokens.deleteMany({
      where: { user_id: { in: allUsers } },
    });
    try {
      await prisma.users.deleteMany({ where: { id: { in: allUsers } } });
    } catch {
      // audit_logs forbid_delete
    }
  }
});

describe("Module 14 — Trainer Dashboard (integration)", () => {
  it("enforces auth, progress.read, active trainer profile, and empty dashboard", async () => {
    expect((await trainerDashboardRoute(makeRequest())).status).toBe(401);
    expect((await trainerDashboardRoute(makeRequest(recToken))).status).toBe(403);
    // Owner without trainer profile -> 403
    expect((await trainerDashboardRoute(makeRequest(ownerToken))).status).toBe(403);
    // Inactive trainer -> 403
    expect(
      (await trainerDashboardRoute(makeRequest(inactiveTrainerToken))).status
    ).toBe(403);

    // On-leave staff profile -> 403
    await prisma.staff_profiles.update({
      where: { user_id: trainerBUserId },
      data: { employment_status: "on_leave" },
    });
    expect((await trainerDashboardRoute(makeRequest(trainerBToken))).status).toBe(403);
    await prisma.staff_profiles.update({
      where: { user_id: trainerBUserId },
      data: { employment_status: "active" },
    });

    // Empty dashboard for trainerB with 0 assigned members
    const emptyRes = await trainerDashboardRoute(makeRequest(trainerBToken));
    expect(emptyRes.status).toBe(200);
    expect((await emptyRes.json()).data).toEqual({
      members_total: 0,
      off_plan: [],
      plans_ending_soon: [],
    });
  });

  it("computes members_total, off_plan, and plans_ending_soon with strict trainer isolation and boundary rules", async () => {
    const gymToday = getGymTodayDate();
    const yesterday = addDaysToDate(gymToday, -1);
    const tenDaysAgo = addDaysToDate(gymToday, -10);
    const fourteenDaysAgo = addDaysToDate(gymToday, -14);
    const tomorrow = addDaysToDate(gymToday, 1);
    const in7Days = addDaysToDate(gymToday, 7);
    const in8Days = addDaysToDate(gymToday, 8);

    // Assign members 0, 1, 2, 3 to Trainer A; member 4 had an ended assignment with Trainer A and is now with Trainer B
    for (let i = 0; i < 4; i++) {
      const ta = await prisma.member_trainer_assignments.create({
        data: {
          member_id: memberIds[i],
          trainer_id: trainerAId,
          start_date: fourteenDaysAgo,
          assigned_by: ownerUserId,
        },
      });
      trainerAssignmentIds.push(ta.id);
    }
    const endedTa = await prisma.member_trainer_assignments.create({
      data: {
        member_id: memberIds[4],
        trainer_id: trainerAId,
        start_date: fourteenDaysAgo,
        end_date: yesterday,
        assigned_by: ownerUserId,
      },
    });
    const tbTa = await prisma.member_trainer_assignments.create({
      data: {
        member_id: memberIds[4],
        trainer_id: trainerBId,
        start_date: gymToday,
        assigned_by: ownerUserId,
      },
    });
    trainerAssignmentIds.push(endedTa.id, tbTa.id);

    // Member 0: active plan ending TODAY, 0 workouts this week, last completed workout 14 days ago => in off_plan AND plans_ending_soon
    const pa0 = await prisma.member_workout_plans.create({
      data: {
        member_id: memberIds[0],
        plan_id: planId,
        assigned_by: trainerAId,
        start_date: fourteenDaysAgo,
        end_date: gymToday,
        status: "active",
      },
    });
    planAssignmentIds.push(pa0.id);
    const s0 = await prisma.workout_sessions.create({
      data: {
        client_id: randomUUID(),
        member_id: memberIds[0],
        assignment_id: pa0.id,
        session_date: fourteenDaysAgo,
        started_at: new Date(fourteenDaysAgo.getTime() + 3600_000),
        finished_at: new Date(fourteenDaysAgo.getTime() + 7200_000),
        status: "completed",
      },
    });
    sessionIds.push(s0.id);

    // Member 1: active plan ending in +7 days, 1 completed workout THIS week (today) => NOT off_plan, YES plans_ending_soon
    const pa1 = await prisma.member_workout_plans.create({
      data: {
        member_id: memberIds[1],
        plan_id: planId,
        assigned_by: trainerAId,
        start_date: tenDaysAgo,
        end_date: in7Days,
        status: "active",
      },
    });
    planAssignmentIds.push(pa1.id);
    const s1 = await prisma.workout_sessions.create({
      data: {
        client_id: randomUUID(),
        member_id: memberIds[1],
        assignment_id: pa1.id,
        session_date: gymToday,
        started_at: new Date(gymToday.getTime() + 3600_000),
        finished_at: new Date(gymToday.getTime() + 7200_000),
        status: "completed",
      },
    });
    sessionIds.push(s1.id);

    // Member 2: paused plan ending today => excluded from BOTH off_plan and plans_ending_soon
    const pa2 = await prisma.member_workout_plans.create({
      data: {
        member_id: memberIds[2],
        plan_id: planId,
        assigned_by: trainerAId,
        start_date: tenDaysAgo,
        end_date: gymToday,
        status: "paused",
      },
    });
    planAssignmentIds.push(pa2.id);

    // Member 3: future-start active plan (starts tomorrow, ends in +8 days) => excluded from BOTH off_plan and plans_ending_soon
    const pa3 = await prisma.member_workout_plans.create({
      data: {
        member_id: memberIds[3],
        plan_id: planId,
        assigned_by: trainerAId,
        start_date: tomorrow,
        end_date: in8Days,
        status: "active",
      },
    });
    planAssignmentIds.push(pa3.id);

    // Member 4 (Trainer B): active plan ending in +8 days, 0 workouts this week => Trainer B sees members_total=1, off_plan=[Member 4], plans_ending_soon=[]
    const pa4 = await prisma.member_workout_plans.create({
      data: {
        member_id: memberIds[4],
        plan_id: planId,
        assigned_by: trainerBId,
        start_date: tenDaysAgo,
        end_date: in8Days,
        status: "active",
      },
    });
    planAssignmentIds.push(pa4.id);

    const resA = await trainerDashboardRoute(makeRequest(trainerAToken));
    expect(resA.status).toBe(200);
    const jsonA = await resA.json();
    expect(jsonA.data.members_total).toBe(4);
    expect(jsonA.data.off_plan).toHaveLength(1);
    expect(jsonA.data.off_plan[0].member.id).toBe(memberIds[0].toString());
    expect(jsonA.data.off_plan[0].planned_days).toBe(3);
    expect(jsonA.data.off_plan[0].completed_this_week).toBe(0);
    expect(jsonA.data.off_plan[0].last_workout_date).toBe(
      formatDateOnly(fourteenDaysAgo)
    );

    expect(
      jsonA.data.plans_ending_soon.map((a: { member: { id: string } }) => a.member.id)
    ).toEqual([memberIds[0].toString(), memberIds[1].toString()]);

    const resB = await trainerDashboardRoute(makeRequest(trainerBToken));
    expect(resB.status).toBe(200);
    const jsonB = await resB.json();
    expect(jsonB.data.members_total).toBe(1);
    expect(jsonB.data.off_plan).toHaveLength(1);
    expect(jsonB.data.off_plan[0].member.id).toBe(memberIds[4].toString());
    expect(jsonB.data.off_plan[0].last_workout_date).toBeNull();
    expect(jsonB.data.plans_ending_soon).toHaveLength(0);
  });
});
