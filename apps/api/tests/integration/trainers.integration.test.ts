import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import { addDaysToDate, formatDateOnly, getGymTodayDate } from "@/lib/utils/date";
import {
  assignMemberToTrainer,
  createTrainerProfile,
  endTrainerAssignment,
  getOwnAssignedTrainer,
  getTrainerStats,
  listAssignmentHistory,
  listTrainerMembers,
  reassignMemberTrainer,
  setTrainerActiveStatus,
  updateTrainerProfile,
} from "@/services/trainers.service";

const suffix = Math.floor(100000 + Math.random() * 899999);
const adminPhone = `+251927${suffix}`;
const tr1Phone = `+251926${suffix}`;
const tr2Phone = `+251925${suffix}`;
const memPhone = `+251924${suffix}`;
const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };

let adminActor: AuthContext;
let trainer1Actor: AuthContext;
let trainer2Actor: AuthContext;
let memberActor: AuthContext;
let trainer1UserId: bigint;
let trainer2UserId: bigint;
let memberId: bigint;

const createdTrainerIds: bigint[] = [];
const createdMemberIds: bigint[] = [];
const createdUserIds: bigint[] = [];

beforeAll(async () => {
  const adminRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "admin" },
    include: { role_permissions: { include: { permissions: true } } },
  });
  const trainerRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "trainer" },
    include: { role_permissions: { include: { permissions: true } } },
  });
  const memberRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "member" },
  });

  const adminUser = await prisma.users.create({
    data: {
      role_id: adminRole.id,
      full_name: "Tr Test Admin",
      phone: adminPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  createdUserIds.push(adminUser.id);
  adminActor = {
    userId: adminUser.id,
    role: "admin",
    permissions: new Set(adminRole.role_permissions.map((rp) => rp.permissions.code)),
    fullName: adminUser.full_name,
    preferredLanguage: "en",
  };

  const t1User = await prisma.users.create({
    data: {
      role_id: trainerRole.id,
      full_name: "Coach Alpha",
      phone: tr1Phone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  trainer1UserId = t1User.id;
  createdUserIds.push(t1User.id);
  await prisma.staff_profiles.create({
    data: { user_id: t1User.id, job_title: "Strength Coach" },
  });
  trainer1Actor = {
    userId: t1User.id,
    role: "trainer",
    permissions: new Set(trainerRole.role_permissions.map((rp) => rp.permissions.code)),
    fullName: t1User.full_name,
    preferredLanguage: "en",
  };

  const t2User = await prisma.users.create({
    data: {
      role_id: trainerRole.id,
      full_name: "Coach Beta",
      phone: tr2Phone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  trainer2UserId = t2User.id;
  createdUserIds.push(t2User.id);
  await prisma.staff_profiles.create({
    data: { user_id: t2User.id, job_title: "Cardio Coach" },
  });
  trainer2Actor = {
    userId: t2User.id,
    role: "trainer",
    permissions: new Set(trainerRole.role_permissions.map((rp) => rp.permissions.code)),
    fullName: t2User.full_name,
    preferredLanguage: "en",
  };

  const mUser = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "Tr Test Member",
      phone: memPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  createdUserIds.push(mUser.id);
  const m = await prisma.members.create({ data: { user_id: mUser.id } });
  memberId = m.id;
  createdMemberIds.push(m.id);
  memberActor = {
    userId: mUser.id,
    role: "member",
    permissions: new Set(),
    fullName: mUser.full_name,
    preferredLanguage: "en",
  };
});

afterAll(async () => {
  try {
    for (const mId of createdMemberIds) {
      await prisma.member_trainer_assignments.deleteMany({
        where: { member_id: mId },
      });
      await prisma.members.deleteMany({ where: { id: mId } });
    }
    for (const tId of createdTrainerIds.reverse()) {
      await prisma.trainers.deleteMany({ where: { id: tId } });
    }
    for (const uId of createdUserIds.reverse()) {
      await prisma.staff_profiles.deleteMany({ where: { user_id: uId } });
      await prisma.users.deleteMany({ where: { id: uId } });
    }
  } catch {
    // ignore FK constraints from append-only audit_logs
  }
  await prisma.$disconnect();
});

describe("Trainers & Trainer Management integration (PostgreSQL)", () => {
  let trainer1Id: bigint;
  let trainer2Id: bigint;

  it("creates trainer profiles, prevents duplicates, and updates profile", async () => {
    const t1 = await createTrainerProfile(
      {
        userId: trainer1UserId.toString(),
        specialization: "Powerlifting",
        bio: "5 years experience",
        isActive: true,
      },
      adminActor,
      meta
    );
    trainer1Id = BigInt(t1.id);
    createdTrainerIds.push(trainer1Id);

    const t2 = await createTrainerProfile(
      {
        userId: trainer2UserId.toString(),
        specialization: "HIIT",
        isActive: true,
      },
      adminActor,
      meta
    );
    trainer2Id = BigInt(t2.id);
    createdTrainerIds.push(trainer2Id);

    // Duplicate trainer profile rejected
    await expect(
      createTrainerProfile(
        { userId: trainer1UserId.toString(), isActive: true },
        adminActor,
        meta
      )
    ).rejects.toThrow(/already exists/i);

    const updated = await updateTrainerProfile(
      trainer1Id,
      { specialization: "Olympic Lifting" },
      trainer1Actor,
      meta
    );
    expect(updated.specialization).toBe("Olympic Lifting");
  });

  it("blocks assigning members to inactive trainers and prevents overlapping assignments", async () => {
    await setTrainerActiveStatus(trainer2Id, false, adminActor, meta);

    await expect(
      assignMemberToTrainer(
        { memberId: memberId.toString(), trainerId: trainer2Id.toString() },
        adminActor,
        meta
      )
    ).rejects.toThrow(/inactive/i);

    await setTrainerActiveStatus(trainer2Id, true, adminActor, meta);

    const fiveDaysAgo = formatDateOnly(addDaysToDate(getGymTodayDate(), -5));
    const a1 = await assignMemberToTrainer(
      {
        memberId: memberId.toString(),
        trainerId: trainer1Id.toString(),
        startDate: fiveDaysAgo,
        reason: "Initial onboarding",
      },
      adminActor,
      meta
    );
    expect(a1.trainerId).toBe(trainer1Id.toString());

    // Overlapping assignment must fail
    await expect(
      assignMemberToTrainer(
        { memberId: memberId.toString(), trainerId: trainer2Id.toString() },
        adminActor,
        meta
      )
    ).rejects.toThrow(/overlap/i);
  });

  it("reassigns member while preserving history and enforces trainer isolation", async () => {
    const reassigned = await reassignMemberTrainer(
      {
        memberId: memberId.toString(),
        newTrainerId: trainer2Id.toString(),
        reason: "Switched to HIIT program",
      },
      adminActor,
      meta
    );
    expect(reassigned.trainerId).toBe(trainer2Id.toString());

    // History has 2 rows (old closed + new active)
    const history = await listAssignmentHistory(
      { page: 1, limit: 20, memberId: memberId.toString() },
      adminActor
    );
    expect(history.total).toBe(2);

    // Trainer 2 sees the member; Trainer 1 cannot access Trainer 2's members or stats
    const t2Members = await listTrainerMembers(trainer2Id, trainer2Actor);
    expect(t2Members.length).toBe(1);

    await expect(listTrainerMembers(trainer2Id, trainer1Actor)).rejects.toThrow(
      /permission/i
    );
    await expect(getTrainerStats(trainer2Id, trainer1Actor)).rejects.toThrow(
      /permission/i
    );

    // Member self-service returns current trainer (Coach Beta)
    const own = await getOwnAssignedTrainer(memberActor);
    expect(own.currentTrainer?.id).toBe(trainer2Id.toString());

    // End assignment cleanly
    const ended = await endTrainerAssignment(
      BigInt(reassigned.id),
      { reason: "Program completed" },
      adminActor,
      meta
    );
    expect(ended.endDate).not.toBeNull();
  });
});
