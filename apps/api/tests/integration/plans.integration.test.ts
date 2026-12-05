import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { AuthContext, requirePermission } from "@/lib/auth/guards";
import { signAccessToken } from "@/lib/security/tokens";
import {
  createPlan,
  createSpecialOffer,
  getPlanById,
  listPlans,
  setPlanActiveStatus,
  updatePlan,
  upsertPlanTranslation,
} from "@/services/plans.service";
import { listPlansQuerySchema } from "@/validators/plans";

const suffix = Math.floor(100000 + Math.random() * 899999);
const ownerPhone = `+251966${suffix}`;
const memberPhone = `+251965${suffix}`;
const planName = `Test Monthly ${Date.now()}`;
const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };

let ownerActor: AuthContext;
let memberActor: AuthContext;
let ownerToken: string;
let memberToken: string;
let createdPlanId: bigint | null = null;
let createdOfferId: bigint | null = null;
let createdMembershipId: bigint | null = null;
let createdMemberId: bigint | null = null;
const createdUserIds: bigint[] = [];

beforeAll(async () => {
  const ownerRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "owner" },
    include: { role_permissions: { include: { permissions: true } } },
  });
  const memberRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "member" },
  });

  const ownerUser = await prisma.users.create({
    data: {
      role_id: ownerRole.id,
      full_name: "Plan Test Owner",
      phone: ownerPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  createdUserIds.push(ownerUser.id);
  const ownerSession = await prisma.refresh_tokens.create({
    data: {
      user_id: ownerUser.id,
      token_hash: `test-plan-owner-${Date.now()}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  ownerToken = signAccessToken(ownerUser.id.toString(), "owner", {
    sessionId: ownerSession.id.toString(),
  }).token;
  ownerActor = {
    userId: ownerUser.id,
    role: "owner",
    permissions: new Set(ownerRole.role_permissions.map((rp) => rp.permissions.code)),
    fullName: ownerUser.full_name,
    preferredLanguage: "en",
  };

  const memberUser = await prisma.users.create({
    data: {
      role_id: memberRole.id,
      full_name: "Plan Test Member",
      phone: memberPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  createdUserIds.push(memberUser.id);
  const member = await prisma.members.create({
    data: { user_id: memberUser.id },
  });
  createdMemberId = member.id;
  const memberSession = await prisma.refresh_tokens.create({
    data: {
      user_id: memberUser.id,
      token_hash: `test-plan-member-${Date.now()}`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  });
  memberToken = signAccessToken(memberUser.id.toString(), "member", {
    sessionId: memberSession.id.toString(),
  }).token;
  memberActor = {
    userId: memberUser.id,
    role: "member",
    permissions: new Set(),
    fullName: memberUser.full_name,
    preferredLanguage: "en",
  };
});

afterAll(async () => {
  try {
    if (createdMembershipId) {
      await prisma.memberships.deleteMany({ where: { id: createdMembershipId } });
    }
    if (createdOfferId) {
      await prisma.special_offers.deleteMany({ where: { id: createdOfferId } });
    }
    if (createdPlanId) {
      await prisma.membership_plans.deleteMany({ where: { id: createdPlanId } });
    }
    if (createdMemberId) {
      await prisma.members.deleteMany({ where: { id: createdMemberId } });
    }
    for (const userId of createdUserIds.reverse()) {
      await prisma.refresh_tokens.deleteMany({ where: { user_id: userId } });
      await prisma.users.deleteMany({ where: { id: userId } });
    }
  } catch {
    // ignore FK constraints from append-only audit_logs
  }
  await prisma.$disconnect();
});

describe("Membership Plans integration (PostgreSQL)", () => {
  it("enforces plans.manage permission and creates a plan while preventing duplicates", async () => {
    const memberReq = new NextRequest("http://localhost:3000/api/v1/plans", {
      headers: { authorization: `Bearer ${memberToken}` },
    });
    await expect(requirePermission(memberReq, "plans.manage")).rejects.toThrow(
      /permission/i
    );

    const ownerReq = new NextRequest("http://localhost:3000/api/v1/plans", {
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    await expect(
      requirePermission(ownerReq, "plans.manage")
    ).resolves.toBeTruthy();

    const plan = await createPlan(
      {
        name: planName,
        durationDays: 30,
        price: 2000,
        description: "Standard 30-day access",
        benefits: ["Gym floor", "Showers"],
        isActive: true,
      },
      ownerActor,
      meta
    );
    createdPlanId = BigInt(plan.id);

    expect(plan.currency).toBe("ETB");
    expect(String(plan.price)).toBe("2000");

    await expect(
      createPlan(
        {
          name: planName,
          durationDays: 30,
          price: 2000,
          benefits: [],
          isActive: true,
        },
        ownerActor,
        meta
      )
    ).rejects.toThrow(/already exists/i);
  });

  it("saves Amharic translation and returns localized plan details", async () => {
    await upsertPlanTranslation(
      createdPlanId!,
      "am",
      { name: "ወርሃዊ እቅድ", description: "የ30 ቀን አገልግሎት" },
      ownerActor,
      meta
    );

    const localized = await getPlanById(createdPlanId!, memberActor, "am");
    expect(localized.name).toBe("ወርሃዊ እቅድ");
    expect(localized.baseName).toBe(planName);
  });

  it("preserves historical membership snapshots when plan price/name is updated", async () => {
    const ms = await prisma.memberships.create({
      data: {
        member_id: createdMemberId!,
        plan_id: createdPlanId!,
        plan_name: planName,
        duration_days: 30,
        price_charged: 2000,
        start_date: new Date("2026-01-01T00:00:00Z"),
        end_date: new Date("2026-01-30T00:00:00Z"),
        created_by: ownerActor.userId,
      },
    });
    createdMembershipId = ms.id;

    const updatedPlan = await updatePlan(
      createdPlanId!,
      { name: `${planName} v2`, price: 2500 },
      ownerActor,
      meta
    );
    expect(String(updatedPlan.price)).toBe("2500");

    // Existing subscription snapshot must remain untouched
    const snapshot = await prisma.memberships.findUniqueOrThrow({
      where: { id: createdMembershipId },
    });
    expect(snapshot.plan_name).toBe(planName);
    expect(snapshot.price_charged.toString()).toBe("2000");
  });

  it("hides deactivated plans from members while keeping them visible to staff", async () => {
    await setPlanActiveStatus(createdPlanId!, false, ownerActor, meta);

    await expect(getPlanById(createdPlanId!, memberActor)).rejects.toThrow(
      /not found/i
    );

    const staffList = await listPlans(
      listPlansQuerySchema.parse({ isActive: "false", search: planName }),
      ownerActor
    );
    expect(staffList.items.some((p) => p.id === createdPlanId!.toString())).toBe(
      true
    );

    await setPlanActiveStatus(createdPlanId!, true, ownerActor, meta);
  });

  it("creates special offers and records audit logs", async () => {
    const offer = await createSpecialOffer(
      {
        planId: createdPlanId!.toString(),
        name: "Launch Discount",
        discountPercent: 15,
        startsOn: "2026-01-01",
        endsOn: "2026-01-31",
        isActive: true,
      },
      ownerActor,
      meta
    );
    createdOfferId = BigInt(offer.id);
    expect(String(offer.discountPercent)).toBe("15");

    const auditCount = await prisma.audit_logs.count({
      where: {
        entity_id: createdPlanId!.toString(),
        entity_type: "membership_plan",
      },
    });
    expect(auditCount).toBeGreaterThanOrEqual(4);
  });
});
