import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import { addDaysToDate, formatDateOnly, getGymTodayDate } from "@/lib/utils/date";
import {
  assignMembership,
  cancelMembership,
  extendMembership,
  freezeMembership,
  getMembershipById,
  listOwnMemberships,
  renewMembership,
  unfreezeMembership,
} from "@/services/memberships.service";

const suffix = Math.floor(100000 + Math.random() * 899999);
const recPhone = `+251955${suffix}`;
const m1Phone = `+251954${suffix}`;
const m2Phone = `+251953${suffix}`;
const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };

let receptionistActor: AuthContext;
let member1Actor: AuthContext;
let member2Actor: AuthContext;
let member1Id: bigint;
let member2Id: bigint;
let activePlanId: bigint;
let inactivePlanId: bigint;
const createdMembershipIds: bigint[] = [];
const createdMemberIds: bigint[] = [];
const createdUserIds: bigint[] = [];

beforeAll(async () => {
  const recRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "receptionist" },
    include: { role_permissions: { include: { permissions: true } } },
  });
  const memberRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "member" },
  });

  const recUser = await prisma.users.create({
    data: {
      role_id: recRole.id,
      full_name: "Sub Test Receptionist",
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

  const u1 = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "Sub Member One",
      phone: m1Phone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  createdUserIds.push(u1.id);
  const m1 = await prisma.members.create({ data: { user_id: u1.id } });
  member1Id = m1.id;
  createdMemberIds.push(m1.id);
  member1Actor = {
    userId: u1.id,
    role: "member",
    permissions: new Set(),
    fullName: u1.full_name,
    preferredLanguage: "en",
  };

  const u2 = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "Sub Member Two",
      phone: m2Phone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  createdUserIds.push(u2.id);
  const m2 = await prisma.members.create({ data: { user_id: u2.id } });
  member2Id = m2.id;
  createdMemberIds.push(m2.id);
  member2Actor = {
    userId: u2.id,
    role: "member",
    permissions: new Set(),
    fullName: u2.full_name,
    preferredLanguage: "en",
  };

  const activePlan = await prisma.membership_plans.create({
    data: {
      name: `Sub Active Plan ${Date.now()}`,
      duration_days: 30,
      price: 1800,
      is_active: true,
    },
  });
  activePlanId = activePlan.id;

  const inactivePlan = await prisma.membership_plans.create({
    data: {
      name: `Sub Inactive Plan ${Date.now()}`,
      duration_days: 30,
      price: 1200,
      is_active: false,
    },
  });
  inactivePlanId = inactivePlan.id;
});

afterAll(async () => {
  try {
    for (const msId of createdMembershipIds.reverse()) {
      await prisma.membership_events.deleteMany({ where: { membership_id: msId } });
      await prisma.membership_freezes.deleteMany({ where: { membership_id: msId } });
      await prisma.memberships.deleteMany({ where: { id: msId } });
    }
    await prisma.membership_plans.deleteMany({
      where: { id: { in: [activePlanId, inactivePlanId] } },
    });
    for (const mId of createdMemberIds.reverse()) {
      await prisma.members.deleteMany({ where: { id: mId } });
    }
    for (const uId of createdUserIds.reverse()) {
      await prisma.users.deleteMany({ where: { id: uId } });
    }
  } catch {
    // ignore FK constraints from append-only audit_logs
  }
  await prisma.$disconnect();
});

describe("Member Subscriptions integration (PostgreSQL)", () => {
  let firstMsId: bigint;
  let renewedMsId: bigint;

  it("rejects inactive plans and price overrides without plans.manage", async () => {
    await expect(
      assignMembership(
        {
          memberId: member1Id.toString(),
          planId: inactivePlanId.toString(),
        },
        receptionistActor,
        meta
      )
    ).rejects.toThrow(/inactive/i);

    await expect(
      assignMembership(
        {
          memberId: member1Id.toString(),
          planId: activePlanId.toString(),
          priceOverride: 500,
        },
        receptionistActor,
        meta
      )
    ).rejects.toThrow(/plans\.manage/i);
  });

  it("assigns an active plan with snapshot, prevents overlap, and tracks unpaid balance", async () => {
    const today = getGymTodayDate();
    const assigned = await assignMembership(
      {
        memberId: member1Id.toString(),
        planId: activePlanId.toString(),
        startDate: formatDateOnly(today),
      },
      receptionistActor,
      meta
    );
    firstMsId = BigInt(assigned.id);
    createdMembershipIds.push(firstMsId);

    expect(assigned.status).toBe("active");
    expect(String(assigned.priceCharged)).toBe("1800");
    expect(String(assigned.balance?.collected)).toBe("0");
    expect(String(assigned.balance?.outstanding)).toBe("1800");

    // Overlapping assignment must be rejected
    await expect(
      assignMembership(
        {
          memberId: member1Id.toString(),
          planId: activePlanId.toString(),
          startDate: formatDateOnly(addDaysToDate(today, 5)),
        },
        receptionistActor,
        meta
      )
    ).rejects.toThrow(/overlap/i);
  });

  it("preserves subscription price snapshot when plan price changes later", async () => {
    await prisma.membership_plans.update({
      where: { id: activePlanId },
      data: { price: 2400 },
    });

    const fetched = await getMembershipById(firstMsId, receptionistActor);
    expect(String(fetched.priceCharged)).toBe("1800");
  });

  it("renews, freezes, unfreezes, and extends memberships", async () => {
    const renewed = await renewMembership(firstMsId, {}, receptionistActor, meta);
    renewedMsId = BigInt(renewed.id);
    createdMembershipIds.push(renewedMsId);

    expect(renewed.renewedFromId).toBe(firstMsId.toString());
    expect(renewed.status).toBe("upcoming");
    expect(String(renewed.priceCharged)).toBe("2400");

    // Same-day freeze & unfreeze (0 elapsed days)
    const frozen = await freezeMembership(
      firstMsId,
      { reason: "Medical travel" },
      receptionistActor,
      meta
    );
    expect(frozen.status).toBe("frozen");

    const unfrozen = await unfreezeMembership(
      firstMsId,
      {},
      receptionistActor,
      meta
    );
    expect(unfrozen.status).toBe("active");

    // Multi-day freeze starting 5 days ago:
    // While `renewedMsId` starts right after `firstMsId.end_date`, unfreezing `firstMsId`
    // would extend `end_date` by 5 days and overlap `renewedMsId` -> 409 MEMBERSHIP_OVERLAP.
    const today = getGymTodayDate();
    const fiveDaysAgo = addDaysToDate(today, -5);
    const yesterday = addDaysToDate(today, -1);

    const multiDayFrozen = await freezeMembership(
      firstMsId,
      { freezeStart: formatDateOnly(fiveDaysAgo), reason: "Work trip" },
      receptionistActor,
      meta
    );
    expect(multiDayFrozen.status).toBe("frozen");

    await expect(
      unfreezeMembership(firstMsId, {}, receptionistActor, meta)
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "MEMBERSHIP_OVERLAP",
    });

    const extended = await extendMembership(
      renewedMsId,
      { extraDays: 5, reason: "Gym maintenance compensation" },
      receptionistActor,
      meta
    );
    expect(extended.durationDays).toBe(35);

    // Cancel the future renewal so `firstMsId` can unfreeze and extend end_date by 5 days
    const cancelledRenewal = await cancelMembership(
      renewedMsId,
      { reason: "Freeing dates for unfreeze extension" },
      receptionistActor,
      meta
    );
    expect(cancelledRenewal.status).toBe("cancelled");

    const multiDayUnfrozen = await unfreezeMembership(
      firstMsId,
      {},
      receptionistActor,
      meta
    );
    expect(multiDayUnfrozen.status).toBe("active");
    expect(multiDayUnfrozen.durationDays).toBe(35);
    expect(multiDayUnfrozen.freezes.length).toBe(1);
    expect(formatDateOnly(multiDayUnfrozen.freezes[0]!.freezeEnd!)).toBe(
      formatDateOnly(yesterday)
    );
  });

  it("unfreezing an expired membership extends end_date by frozen days and stays expired if still in past", async () => {
    const today = getGymTodayDate();
    const pastStart = addDaysToDate(today, -60);
    const pastEnd = addDaysToDate(today, -31);
    const freezeStart = addDaysToDate(today, -10);

    const expiredSub = await assignMembership(
      {
        memberId: member2Id.toString(),
        planId: activePlanId.toString(),
        startDate: formatDateOnly(pastStart),
        endDate: formatDateOnly(pastEnd),
      },
      receptionistActor,
      meta
    );
    const expiredSubId = BigInt(expiredSub.id);
    createdMembershipIds.push(expiredSubId);
    expect(expiredSub.status).toBe("expired");

    const frozenExpired = await freezeMembership(
      expiredSubId,
      { freezeStart: formatDateOnly(freezeStart), reason: "Past freeze" },
      receptionistActor,
      meta
    );
    expect(frozenExpired.status).toBe("frozen");

    const unfrozenExpired = await unfreezeMembership(
      expiredSubId,
      {},
      receptionistActor,
      meta
    );
    expect(unfrozenExpired.status).toBe("expired");
    expect(unfrozenExpired.durationDays).toBe(40);
  });

  it("enforces member ownership isolation and supports new assignment after cancelled renewal", async () => {
    // Member 1 can view their own subscriptions
    const own = await listOwnMemberships(member1Actor);
    expect(own.length).toBe(2);

    // Member 2 cannot view Member 1's subscription
    await expect(getMembershipById(firstMsId, member2Actor)).rejects.toThrow(
      /permission/i
    );

    // Because cancelled memberships are excluded from membership_no_overlap,
    // a new membership for member2 in the current range works
    const m2Sub = await assignMembership(
      {
        memberId: member2Id.toString(),
        planId: activePlanId.toString(),
      },
      receptionistActor,
      meta
    );
    createdMembershipIds.push(BigInt(m2Sub.id));
    expect(m2Sub.status).toBe("active");
  });
});
