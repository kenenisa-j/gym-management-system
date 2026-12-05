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
import { parseBigIntId } from "@/validators/users-staff";
import {
  CreatePlanInput,
  CreateSpecialOfferInput,
  ListOffersQuery,
  ListPlansQuery,
  UpdatePlanInput,
  UpdateSpecialOfferInput,
  UpsertPlanTranslationInput,
} from "@/validators/plans";

const PLAN_INCLUDE = {
  membership_plan_translations: {
    select: {
      language: true,
      name: true,
      description: true,
      updated_at: true,
    },
  },
  _count: {
    select: {
      memberships: true,
    },
  },
} satisfies Prisma.membership_plansInclude;

type PlanWithTranslations = Prisma.membership_plansGetPayload<{
  include: typeof PLAN_INCLUDE;
}>;

function formatPlan(plan: PlanWithTranslations, lang?: "en" | "am" | "om") {
  const translation =
    lang && lang !== "en"
      ? plan.membership_plan_translations.find((t) => t.language === lang)
      : undefined;

  return {
    id: plan.id.toString(),
    name: translation?.name ?? plan.name,
    baseName: plan.name,
    durationDays: plan.duration_days,
    price: plan.price,
    currency: "ETB",
    description: translation?.description ?? plan.description,
    baseDescription: plan.description,
    benefits: plan.benefits,
    isActive: plan.is_active,
    subscriptionCount: plan._count.memberships,
    translations: plan.membership_plan_translations.map((t) => ({
      language: t.language,
      name: t.name,
      description: t.description,
      updatedAt: t.updated_at,
    })),
    createdAt: plan.created_at,
    updatedAt: plan.updated_at,
  };
}

export async function listPlans(query: ListPlansQuery, actor: AuthContext) {
  const canViewInactive =
    actor.permissions.has("plans.manage") ||
    actor.permissions.has("memberships.manage");

  const where: Prisma.membership_plansWhereInput = {};

  if (!canViewInactive) {
    where.is_active = true;
  } else if (query.isActive !== undefined) {
    where.is_active = query.isActive;
  }

  if (query.search) {
    const term = query.search.trim();
    where.OR = [
      { name: { contains: term, mode: "insensitive" } },
      { description: { contains: term, mode: "insensitive" } },
    ];
  }

  const orderByMap: Record<
    ListPlansQuery["sortBy"],
    Prisma.membership_plansOrderByWithRelationInput
  > = {
    createdAt: { created_at: query.sortOrder },
    name: { name: query.sortOrder },
    price: { price: query.sortOrder },
    durationDays: { duration_days: query.sortOrder },
  };

  const skip = (query.page - 1) * query.limit;
  const total = await prisma.membership_plans.count({ where });
  const rows = await prisma.membership_plans.findMany({
    where,
    orderBy: orderByMap[query.sortBy],
    skip,
    take: query.limit,
    include: PLAN_INCLUDE,
  });

  return {
    items: rows.map((p) => formatPlan(p, query.lang)),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function getPlanById(
  planId: bigint,
  actor: AuthContext,
  lang?: "en" | "am" | "om"
) {
  const plan = await prisma.membership_plans.findUnique({
    where: { id: planId },
    include: PLAN_INCLUDE,
  });

  if (!plan) {
    throw new NotFoundError("Membership plan not found");
  }

  const canViewInactive =
    actor.permissions.has("plans.manage") ||
    actor.permissions.has("memberships.manage");

  if (!plan.is_active && !canViewInactive) {
    throw new NotFoundError("Membership plan not found");
  }

  return formatPlan(plan, lang);
}

export async function createPlan(
  input: CreatePlanInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const existing = await prisma.membership_plans.findFirst({
    where: { name: { equals: input.name, mode: "insensitive" } },
    select: { id: true },
  });
  if (existing) {
    throw new ConflictError("A membership plan with this name already exists");
  }

  const created = await prisma.$transaction(async (tx) => {
    const plan = await tx.membership_plans.create({
      data: {
        name: input.name,
        duration_days: input.durationDays,
        price: input.price,
        description: input.description ?? null,
        benefits: input.benefits,
        is_active: input.isActive,
      },
      include: PLAN_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "plan.created",
      entityType: "membership_plan",
      entityId: plan.id.toString(),
      afterData: {
        name: plan.name,
        durationDays: plan.duration_days,
        price: plan.price.toString(),
        isActive: plan.is_active,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return plan;
  });

  return formatPlan(created);
}

export async function updatePlan(
  planId: bigint,
  input: UpdatePlanInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const existing = await prisma.membership_plans.findUnique({
    where: { id: planId },
  });
  if (!existing) {
    throw new NotFoundError("Membership plan not found");
  }

  if (input.name && input.name.toLowerCase() !== existing.name.toLowerCase()) {
    const duplicate = await prisma.membership_plans.findFirst({
      where: {
        name: { equals: input.name, mode: "insensitive" },
        id: { not: planId },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictError("A membership plan with this name already exists");
    }
  }

  // Note: Updating a plan never modifies existing rows in `memberships` (which store snapshots).
  const updated = await prisma.$transaction(async (tx) => {
    const plan = await tx.membership_plans.update({
      where: { id: planId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.durationDays !== undefined
          ? { duration_days: input.durationDays }
          : {}),
        ...(input.price !== undefined ? { price: input.price } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.benefits !== undefined ? { benefits: input.benefits } : {}),
        ...(input.isActive !== undefined ? { is_active: input.isActive } : {}),
      },
      include: PLAN_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "plan.updated",
      entityType: "membership_plan",
      entityId: planId.toString(),
      beforeData: {
        name: existing.name,
        durationDays: existing.duration_days,
        price: existing.price.toString(),
        isActive: existing.is_active,
      },
      afterData: input,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return plan;
  });

  return formatPlan(updated);
}

export async function setPlanActiveStatus(
  planId: bigint,
  isActive: boolean,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const existing = await prisma.membership_plans.findUnique({
    where: { id: planId },
  });
  if (!existing) {
    throw new NotFoundError("Membership plan not found");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const plan = await tx.membership_plans.update({
      where: { id: planId },
      data: { is_active: isActive },
      include: PLAN_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: isActive ? "plan.activated" : "plan.deactivated",
      entityType: "membership_plan",
      entityId: planId.toString(),
      beforeData: { isActive: existing.is_active },
      afterData: { isActive },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return plan;
  });

  return formatPlan(updated);
}

export async function upsertPlanTranslation(
  planId: bigint,
  language: "am" | "om",
  input: UpsertPlanTranslationInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const plan = await prisma.membership_plans.findUnique({
    where: { id: planId },
    select: { id: true },
  });
  if (!plan) {
    throw new NotFoundError("Membership plan not found");
  }

  const translation = await prisma.$transaction(async (tx) => {
    const saved = await tx.membership_plan_translations.upsert({
      where: { plan_id_language: { plan_id: planId, language } },
      create: {
        plan_id: planId,
        language,
        name: input.name,
        description: input.description ?? null,
        updated_by: actor.userId,
      },
      update: {
        name: input.name,
        description: input.description ?? null,
        updated_by: actor.userId,
        updated_at: new Date(),
      },
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "plan.translation_saved",
      entityType: "membership_plan",
      entityId: planId.toString(),
      afterData: { language, name: input.name },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return saved;
  });

  return {
    planId: translation.plan_id.toString(),
    language: translation.language,
    name: translation.name,
    description: translation.description,
    updatedAt: translation.updated_at,
  };
}

// =====================================================================
// SPECIAL OFFERS
// =====================================================================

export async function listSpecialOffers(
  query: ListOffersQuery,
  actor: AuthContext
) {
  const canViewInactive =
    actor.permissions.has("plans.manage") ||
    actor.permissions.has("memberships.manage");

  const where: Prisma.special_offersWhereInput = {};

  if (!canViewInactive) {
    where.is_active = true;
  } else if (query.isActive !== undefined) {
    where.is_active = query.isActive;
  }

  if (query.planId) {
    where.plan_id = parseBigIntId(query.planId, "plan ID");
  }

  const skip = (query.page - 1) * query.limit;
  const total = await prisma.special_offers.count({ where });
  const rows = await prisma.special_offers.findMany({
    where,
    orderBy: [{ starts_on: "desc" }, { id: "desc" }],
    skip,
    take: query.limit,
    include: {
      membership_plans: { select: { id: true, name: true } },
    },
  });

  return {
    items: rows.map((o) => ({
      id: o.id.toString(),
      planId: o.plan_id?.toString() ?? null,
      planName: o.membership_plans?.name ?? null,
      name: o.name,
      discountPercent: o.discount_percent,
      discountAmount: o.discount_amount,
      startsOn: o.starts_on,
      endsOn: o.ends_on,
      isActive: o.is_active,
    })),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function createSpecialOffer(
  input: CreateSpecialOfferInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  let planId: bigint | null = null;
  if (input.planId) {
    planId = parseBigIntId(input.planId, "plan ID");
    const plan = await prisma.membership_plans.findUnique({
      where: { id: planId },
      select: { id: true },
    });
    if (!plan) {
      throw new NotFoundError("Referenced membership plan not found");
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const offer = await tx.special_offers.create({
      data: {
        plan_id: planId,
        name: input.name,
        discount_percent: input.discountPercent ?? null,
        discount_amount: input.discountAmount ?? null,
        starts_on: new Date(`${input.startsOn}T00:00:00Z`),
        ends_on: new Date(`${input.endsOn}T00:00:00Z`),
        is_active: input.isActive,
        created_by: actor.userId,
      },
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "offer.created",
      entityType: "special_offer",
      entityId: offer.id.toString(),
      afterData: {
        planId: planId?.toString() ?? null,
        name: offer.name,
        discountPercent: offer.discount_percent?.toString() ?? null,
        discountAmount: offer.discount_amount?.toString() ?? null,
        startsOn: input.startsOn,
        endsOn: input.endsOn,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return offer;
  });

  return {
    id: created.id.toString(),
    planId: created.plan_id?.toString() ?? null,
    name: created.name,
    discountPercent: created.discount_percent,
    discountAmount: created.discount_amount,
    startsOn: created.starts_on,
    endsOn: created.ends_on,
    isActive: created.is_active,
  };
}

export async function updateSpecialOffer(
  offerId: bigint,
  input: UpdateSpecialOfferInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const existing = await prisma.special_offers.findUnique({
    where: { id: offerId },
  });
  if (!existing) {
    throw new NotFoundError("Special offer not found");
  }

  const nextStarts = input.startsOn
    ? new Date(`${input.startsOn}T00:00:00Z`)
    : existing.starts_on;
  const nextEnds = input.endsOn
    ? new Date(`${input.endsOn}T00:00:00Z`)
    : existing.ends_on;

  if (nextEnds < nextStarts) {
    throw new ValidationError("endsOn must be on or after startsOn");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const offer = await tx.special_offers.update({
      where: { id: offerId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.startsOn !== undefined ? { starts_on: nextStarts } : {}),
        ...(input.endsOn !== undefined ? { ends_on: nextEnds } : {}),
        ...(input.isActive !== undefined ? { is_active: input.isActive } : {}),
      },
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "offer.updated",
      entityType: "special_offer",
      entityId: offerId.toString(),
      afterData: input,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return offer;
  });

  return {
    id: updated.id.toString(),
    planId: updated.plan_id?.toString() ?? null,
    name: updated.name,
    discountPercent: updated.discount_percent,
    discountAmount: updated.discount_amount,
    startsOn: updated.starts_on,
    endsOn: updated.ends_on,
    isActive: updated.is_active,
  };
}
