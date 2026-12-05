import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import { addDaysToDate, getGymTodayDate } from "@/lib/utils/date";
import {
  autoCloseOpenVisits,
  getGymBusySummary,
  getMemberAttendanceStats,
  getOwnAttendanceStats,
  getTodayAttendance,
  listAttendance,
  listOwnAttendance,
  manualCheckIn,
  qrCheckIn,
  qrCheckOut,
  rotateGymQrToken,
} from "@/services/attendance.service";

const suffix = Math.floor(100000 + Math.random() * 899999);
const ownerPhone = `+251933${suffix}`;
const recPhone = `+251932${suffix}`;
const activePhone = `+251931${suffix}`;
const expiredPhone = `+251930${suffix}`;
const frozenPhone = `+251929${suffix}`;
const cancelledPhone = `+251928${suffix}`;
const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };

let ownerActor: AuthContext;
let receptionistActor: AuthContext;
let activeMemberActor: AuthContext;
let expiredMemberActor: AuthContext;
let frozenMemberActor: AuthContext;
let cancelledMemberActor: AuthContext;

let activeMemberId: bigint;
let expiredMemberId: bigint;
let frozenMemberId: bigint;
let cancelledMemberId: bigint;
let rawQrToken: string;

const createdAttendanceIds: bigint[] = [];
const createdMembershipIds: bigint[] = [];
const createdMemberIds: bigint[] = [];
const createdUserIds: bigint[] = [];
let createdPlanId: bigint;

beforeAll(async () => {
  const ownerRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "owner" },
    include: { role_permissions: { include: { permissions: true } } },
  });
  const recRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "receptionist" },
    include: { role_permissions: { include: { permissions: true } } },
  });
  const memberRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "member" },
  });

  const ownerUser = await prisma.users.create({
    data: {
      role_id: ownerRole.id,
      full_name: "Att Test Owner",
      phone: ownerPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  createdUserIds.push(ownerUser.id);
  ownerActor = {
    userId: ownerUser.id,
    role: "owner",
    permissions: new Set(ownerRole.role_permissions.map((rp) => rp.permissions.code)),
    fullName: ownerUser.full_name,
    preferredLanguage: "en",
  };

  const recUser = await prisma.users.create({
    data: {
      role_id: recRole.id,
      full_name: "Att Test Receptionist",
      phone: recPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  createdUserIds.push(recUser.id);
  receptionistActor = {
    userId: recUser.id,
    role: "receptionist",
    permissions: new Set(recRole.role_permissions.map((rp) => rp.permissions.code)),
    fullName: recUser.full_name,
    preferredLanguage: "en",
  };

  const plan = await prisma.membership_plans.create({
    data: {
      name: `Att Plan ${Date.now()}`,
      duration_days: 30,
      price: 1500,
      is_active: true,
    },
  });
  createdPlanId = plan.id;

  const today = getGymTodayDate();

  async function makeMember(name: string, phone: string) {
    const u = await prisma.users.create({
      data: {
        role_id: memberRole.id,
        full_name: name,
        phone,
        status: "active",
        activated_at: new Date(),
        password_hash: "test-placeholder-hash",
      },
    });
    createdUserIds.push(u.id);
    const m = await prisma.members.create({ data: { user_id: u.id } });
    createdMemberIds.push(m.id);
    return {
      memberId: m.id,
      actor: {
        userId: u.id,
        role: "member",
        permissions: new Set<string>(),
        fullName: u.full_name,
        preferredLanguage: "en",
      } satisfies AuthContext,
    };
  }

  // 1. Active member
  const mActive = await makeMember("Active Member", activePhone);
  activeMemberId = mActive.memberId;
  activeMemberActor = mActive.actor;
  const msActive = await prisma.memberships.create({
    data: {
      member_id: activeMemberId,
      plan_id: plan.id,
      plan_name: plan.name,
      duration_days: 30,
      price_charged: 1500,
      start_date: addDaysToDate(today, -5),
      end_date: addDaysToDate(today, 24),
    },
  });
  createdMembershipIds.push(msActive.id);

  // 2. Expired member (beyond grace_days)
  const mExpired = await makeMember("Expired Member", expiredPhone);
  expiredMemberId = mExpired.memberId;
  expiredMemberActor = mExpired.actor;
  const msExpired = await prisma.memberships.create({
    data: {
      member_id: expiredMemberId,
      plan_id: plan.id,
      plan_name: plan.name,
      duration_days: 30,
      price_charged: 1500,
      start_date: addDaysToDate(today, -60),
      end_date: addDaysToDate(today, -31),
    },
  });
  createdMembershipIds.push(msExpired.id);

  // 3. Frozen member
  const mFrozen = await makeMember("Frozen Member", frozenPhone);
  frozenMemberId = mFrozen.memberId;
  frozenMemberActor = mFrozen.actor;
  const msFrozen = await prisma.memberships.create({
    data: {
      member_id: frozenMemberId,
      plan_id: plan.id,
      plan_name: plan.name,
      duration_days: 30,
      price_charged: 1500,
      start_date: addDaysToDate(today, -5),
      end_date: addDaysToDate(today, 24),
    },
  });
  createdMembershipIds.push(msFrozen.id);
  await prisma.membership_freezes.create({
    data: {
      membership_id: msFrozen.id,
      freeze_start: addDaysToDate(today, -1),
      reason: "Travel",
    },
  });

  // 4. Cancelled member
  const mCancelled = await makeMember("Cancelled Member", cancelledPhone);
  cancelledMemberId = mCancelled.memberId;
  cancelledMemberActor = mCancelled.actor;
  const msCancelled = await prisma.memberships.create({
    data: {
      member_id: cancelledMemberId,
      plan_id: plan.id,
      plan_name: plan.name,
      duration_days: 30,
      price_charged: 1500,
      start_date: addDaysToDate(today, -5),
      end_date: addDaysToDate(today, 24),
      cancelled_at: new Date(),
      cancel_reason: "Cancelled",
    },
  });
  createdMembershipIds.push(msCancelled.id);
});

afterAll(async () => {
  try {
    for (const id of createdAttendanceIds.reverse()) {
      await prisma.attendance.deleteMany({ where: { id } });
    }
    for (const mId of createdMemberIds) {
      await prisma.attendance.deleteMany({ where: { member_id: mId } });
      await prisma.checkin_attempts.deleteMany({ where: { member_id: mId } });
    }
    for (const msId of createdMembershipIds.reverse()) {
      await prisma.membership_freezes.deleteMany({ where: { membership_id: msId } });
      await prisma.memberships.deleteMany({ where: { id: msId } });
    }
    await prisma.membership_plans.deleteMany({ where: { id: createdPlanId } });
    for (const mId of createdMemberIds.reverse()) {
      await prisma.members.deleteMany({ where: { id: mId } });
    }
    for (const uId of createdUserIds.reverse()) {
      await prisma.qr_tokens.deleteMany({ where: { created_by: uId } });
      await prisma.users.deleteMany({ where: { id: uId } });
    }
  } catch {
    // ignore FK constraints from append-only audit_logs
  }
  await prisma.$disconnect();
});

describe("Attendance & Check-In integration (PostgreSQL)", () => {
  it("rotates QR token and rejects invalid QR scans", async () => {
    const qr = await rotateGymQrToken(ownerActor, meta);
    rawQrToken = qr.rawToken;
    expect(rawQrToken.length).toBeGreaterThan(20);

    await expect(
      qrCheckIn(
        { qrToken: "completely-invalid-qr-token-value" },
        activeMemberActor,
        meta
      )
    ).rejects.toThrow(/invalid or revoked/i);
  });

  it("handles concurrent QR check-in safely, prevents duplicates, and records check-out duration", async () => {
    const [r1, r2] = await Promise.allSettled([
      qrCheckIn({ qrToken: rawQrToken }, activeMemberActor, meta),
      qrCheckIn({ qrToken: rawQrToken }, activeMemberActor, meta),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
    const rejected = [r1, r2].filter((r) => r.status === "rejected");
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    // Duplicate check-in while checked in is rejected
    await expect(
      qrCheckIn({ qrToken: rawQrToken }, activeMemberActor, meta)
    ).rejects.toThrow(/already checked in/i);

    // Check-out succeeds and computes durationSeconds
    const checkedOut = await qrCheckOut(
      { qrToken: rawQrToken },
      activeMemberActor
    );
    expect(checkedOut.checkedOutAt).not.toBeNull();
    expect(checkedOut.durationSeconds).toBeGreaterThanOrEqual(0);

    // Duplicate check-out / check-in after check-out is rejected
    await expect(
      qrCheckOut({ qrToken: rawQrToken }, activeMemberActor)
    ).rejects.toThrow(/not currently checked in/i);
    await expect(
      qrCheckIn({ qrToken: rawQrToken }, activeMemberActor, meta)
    ).rejects.toThrow(/already checked out/i);
  });

  it("rejects expired, frozen, and cancelled memberships, and enforces override permission", async () => {
    await expect(
      qrCheckIn({ qrToken: rawQrToken }, expiredMemberActor, meta)
    ).rejects.toThrow(/expired/i);

    await expect(
      qrCheckIn({ qrToken: rawQrToken }, frozenMemberActor, meta)
    ).rejects.toThrow(/frozen/i);

    await expect(
      qrCheckIn({ qrToken: rawQrToken }, cancelledMemberActor, meta)
    ).rejects.toThrow(/expired/i);

    // Receptionist does not have attendance.override
    await expect(
      manualCheckIn(
        {
          memberId: expiredMemberId.toString(),
          override: true,
          overrideReason: "Grace exception",
        },
        receptionistActor,
        meta
      )
    ).rejects.toThrow(/permission/i);

    // Owner has attendance.override
    const overridden = await manualCheckIn(
      {
        memberId: expiredMemberId.toString(),
        override: true,
        overrideReason: "Owner approved 1-day pass",
      },
      ownerActor,
      meta
    );
    expect(overridden.overrideReason).toBe("Owner approved 1-day pass");
  });

  it("auto-closes forgotten open visits from previous days", async () => {
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000);
    const oldVisit = await prisma.attendance.create({
      data: {
        member_id: frozenMemberId,
        local_date: twoDaysAgo,
        checked_in_at: twoDaysAgo,
        check_in_method: "manual",
        recorded_by: ownerActor.userId,
      },
    });
    createdAttendanceIds.push(oldVisit.id);

    const res = await autoCloseOpenVisits(ownerActor, meta);
    expect(res.closedCount).toBeGreaterThanOrEqual(1);

    const updated = await prisma.attendance.findUniqueOrThrow({
      where: { id: oldVisit.id },
    });
    expect(updated.auto_closed).toBe(true);
    expect(updated.checked_out_at).not.toBeNull();
  });

  it("enforces member isolation and returns history, today checkins, and busy stats", async () => {
    const ownHistory = await listOwnAttendance(
      { page: 1, limit: 20, sortOrder: "desc" },
      activeMemberActor
    );
    expect(ownHistory.total).toBeGreaterThanOrEqual(1);

    const ownStats = await getOwnAttendanceStats(activeMemberActor);
    expect(ownStats.totalVisits).toBeGreaterThanOrEqual(1);

    await expect(
      getMemberAttendanceStats(activeMemberId, expiredMemberActor)
    ).rejects.toThrow(/permission/i);

    const staffList = await listAttendance(
      { page: 1, limit: 20, sortOrder: "desc", memberId: activeMemberId.toString() },
      receptionistActor
    );
    expect(staffList.total).toBeGreaterThanOrEqual(1);

    const today = await getTodayAttendance(receptionistActor);
    expect(today.some((t) => t.memberId === activeMemberId.toString())).toBe(
      true
    );

    const busy = await getGymBusySummary();
    expect(busy.now).toBeDefined();
  });
});
