import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors/app-error";
import { ClientMetadata } from "@/lib/http/request";
import { recordAuditLog } from "@/lib/audit/audit-log";
import {
  addDaysToDate,
  formatDateOnly,
  getGymTodayDate,
  parseDateOnly,
} from "@/lib/utils/date";
import { parseBigIntId } from "@/validators/users-staff";
import {
  AssignMembershipInput,
  CancelMembershipInput,
  ExtendMembershipInput,
  FreezeMembershipInput,
  ListMembershipsQuery,
  RenewMembershipInput,
  UnfreezeMembershipInput,
} from "@/validators/memberships";

const MEMBERSHIP_INCLUDE = {
  members: {
    select: {
      id: true,
      user_id: true,
      membership_code: true,
      users_members_user_idTousers: {
        select: { full_name: true, phone: true },
      },
    },
  },
  membership_plans: {
    select: { id: true, name: true, is_active: true },
  },
  special_offers: {
    select: { id: true, name: true, discount_percent: true, discount_amount: true },
  },
  membership_freezes: {
    orderBy: { freeze_start: "desc" },
  },
  membership_events: {
    orderBy: { created_at: "asc" },
    select: {
      id: true,
      event_type: true,
      details: true,
      actor_id: true,
      created_at: true,
    },
  },
} satisfies Prisma.membershipsInclude;

type MembershipWithRelations = Prisma.membershipsGetPayload<{
  include: typeof MEMBERSHIP_INCLUDE;
}>;

type BalanceRow = {
  membership_id: bigint | null;
  collected: Prisma.Decimal | null;
  awaiting_verification: Prisma.Decimal | null;
  outstanding: Prisma.Decimal | null;
  not_yet_paid: Prisma.Decimal | null;
  overpaid: Prisma.Decimal | null;
};

function computeSubscriptionStatus(
  ms: MembershipWithRelations,
  gymToday: Date
): "cancelled" | "frozen" | "upcoming" | "active" | "expired" {
  if (ms.cancelled_at) return "cancelled";

  const isFrozen = ms.membership_freezes.some((f) => {
    const startOk = f.freeze_start <= gymToday;
    const endOk = f.freeze_end === null || f.freeze_end >= gymToday;
    return startOk && endOk;
  });
  if (isFrozen) return "frozen";

  if (ms.start_date > gymToday) return "upcoming";
  if (ms.end_date < gymToday) return "expired";
  return "active";
}

function formatMembership(
  ms: MembershipWithRelations,
  gymToday: Date,
  balance?: BalanceRow
) {
  return {
    id: ms.id.toString(),
    memberId: ms.member_id.toString(),
    membershipCode: ms.members.membership_code,
    memberName: ms.members.users_members_user_idTousers.full_name,
    memberPhone: ms.members.users_members_user_idTousers.phone,
    planId: ms.plan_id.toString(),
    planName: ms.plan_name,
    durationDays: ms.duration_days,
    priceCharged: ms.price_charged,
    prepaidAmount: ms.prepaid_amount,
    currency: "ETB",
    offerId: ms.offer_id?.toString() ?? null,
    offerName: ms.special_offers?.name ?? null,
    startDate: ms.start_date,
    endDate: ms.end_date,
    renewedFromId: ms.renewed_from_id?.toString() ?? null,
    status: computeSubscriptionStatus(ms, gymToday),
    cancelledAt: ms.cancelled_at,
    cancelReason: ms.cancel_reason,
    freezes: ms.membership_freezes.map((f) => ({
      id: f.id.toString(),
      freezeStart: f.freeze_start,
      freezeEnd: f.freeze_end,
      reason: f.reason,
      createdAt: f.created_at,
    })),
    events: ms.membership_events.map((e) => ({
      id: e.id.toString(),
      eventType: e.event_type,
      details: e.details,
      actorId: e.actor_id?.toString() ?? null,
      createdAt: e.created_at,
    })),
    balance: balance
      ? {
          collected: balance.collected,
          awaitingVerification: balance.awaiting_verification,
          outstanding: balance.outstanding,
          notYetPaid: balance.not_yet_paid,
          overpaid: balance.overpaid,
        }
      : null,
    createdAt: ms.created_at,
  };
}

async function fetchBalanceMap(membershipIds: bigint[]) {
  if (membershipIds.length === 0) return new Map<string, BalanceRow>();
  const rows = await prisma.v_membership_balance.findMany({
    where: { membership_id: { in: membershipIds } },
  });
  return new Map(
    rows
      .filter((r) => r.membership_id !== null)
      .map((r) => [r.membership_id!.toString(), r])
  );
}

function handleOverlapConstraintError(error: unknown): never {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes("membership_no_overlap")) {
    throw new AppError(
      "Membership dates overlap with an existing active or scheduled membership",
      409,
      "MEMBERSHIP_OVERLAP"
    );
  }
  if (msg.includes("freeze_no_overlap")) {
    throw new ConflictError(
      "Freeze dates overlap with an existing freeze period on this membership"
    );
  }
  throw error;
}

async function resolvePlanAndPrice(
  planId: bigint,
  offerIdRaw: string | null | undefined,
  startDate: Date,
  priceOverride: number | undefined,
  actor: AuthContext
) {
  const plan = await prisma.membership_plans.findUnique({
    where: { id: planId },
  });
  if (!plan) {
    throw new NotFoundError("Membership plan not found");
  }
  if (!plan.is_active) {
    throw new ValidationError(
      "Inactive membership plans cannot be assigned or renewed"
    );
  }

  let offerId: bigint | null = null;
  let finalPrice = Number(plan.price.toString());

  if (offerIdRaw) {
    offerId = parseBigIntId(offerIdRaw, "offer ID");
    const offer = await prisma.special_offers.findUnique({
      where: { id: offerId },
    });
    if (!offer || !offer.is_active) {
      throw new ValidationError("Special offer is invalid or inactive");
    }
    if (offer.plan_id !== null && offer.plan_id !== plan.id) {
      throw new ValidationError("Special offer does not apply to this plan");
    }
    if (startDate < offer.starts_on || startDate > offer.ends_on) {
      throw new ValidationError(
        "Special offer is not valid for the selected start date"
      );
    }

    if (offer.discount_percent !== null) {
      const pct = Number(offer.discount_percent.toString());
      finalPrice = Math.max(0, Number((finalPrice * (1 - pct / 100)).toFixed(2)));
    } else if (offer.discount_amount !== null) {
      const amt = Number(offer.discount_amount.toString());
      finalPrice = Math.max(0, Number((finalPrice - amt).toFixed(2)));
    }
  }

  let isPriceOverridden = false;
  if (priceOverride !== undefined) {
    if (!actor.permissions.has("plans.manage")) {
      throw new ForbiddenError(
        "Only users with 'plans.manage' permission can override subscription prices"
      );
    }
    finalPrice = Number(priceOverride.toFixed(2));
    isPriceOverridden = true;
  }

  return { plan, offerId, finalPrice, isPriceOverridden };
}

async function assertCanReadMemberSubscription(
  memberId: bigint,
  memberUserId: bigint,
  actor: AuthContext
) {
  if (memberUserId === actor.userId) return;

  if (
    !actor.permissions.has("memberships.manage") &&
    !actor.permissions.has("members.read")
  ) {
    throw new ForbiddenError(
      "You do not have permission to view this subscription"
    );
  }

  if (actor.role === "trainer") {
    const trainer = await prisma.trainers.findUnique({
      where: { user_id: actor.userId },
      select: { id: true },
    });
    if (!trainer) {
      throw new ForbiddenError("Trainer profile not found");
    }
    const assigned = await prisma.member_trainer_assignments.findFirst({
      where: {
        member_id: memberId,
        trainer_id: trainer.id,
        OR: [{ end_date: null }, { end_date: { gte: getGymTodayDate() } }],
      },
      select: { id: true },
    });
    if (!assigned) {
      throw new ForbiddenError(
        "Trainers can only view subscriptions for their assigned members"
      );
    }
  }
}

export async function listMemberships(
  query: ListMembershipsQuery,
  actor: AuthContext
) {
  const gymToday = getGymTodayDate();
  const where: Prisma.membershipsWhereInput = {};

  if (actor.role === "trainer") {
    const trainer = await prisma.trainers.findUnique({
      where: { user_id: actor.userId },
      select: { id: true },
    });
    if (!trainer) {
      return { items: [], total: 0, page: query.page, limit: query.limit };
    }
    where.members = {
      member_trainer_assignments: {
        some: {
          trainer_id: trainer.id,
          OR: [{ end_date: null }, { end_date: { gte: gymToday } }],
        },
      },
    };
  }

  if (query.memberId) {
    where.member_id = parseBigIntId(query.memberId, "member ID");
  }
  if (query.planId) {
    where.plan_id = parseBigIntId(query.planId, "plan ID");
  }

  if (query.status === "cancelled") {
    where.cancelled_at = { not: null };
  } else if (query.status === "upcoming") {
    where.cancelled_at = null;
    where.start_date = { gt: gymToday };
  } else if (query.status === "expired") {
    where.cancelled_at = null;
    where.end_date = { lt: gymToday };
  } else if (query.status === "frozen") {
    where.cancelled_at = null;
    where.membership_freezes = {
      some: {
        freeze_start: { lte: gymToday },
        OR: [{ freeze_end: null }, { freeze_end: { gte: gymToday } }],
      },
    };
  } else if (query.status === "active") {
    where.cancelled_at = null;
    where.start_date = { lte: gymToday };
    where.end_date = { gte: gymToday };
    where.membership_freezes = {
      none: {
        freeze_start: { lte: gymToday },
        OR: [{ freeze_end: null }, { freeze_end: { gte: gymToday } }],
      },
    };
  }

  const orderByMap: Record<
    ListMembershipsQuery["sortBy"],
    Prisma.membershipsOrderByWithRelationInput
  > = {
    startDate: { start_date: query.sortOrder },
    endDate: { end_date: query.sortOrder },
    createdAt: { created_at: query.sortOrder },
  };

  const skip = (query.page - 1) * query.limit;
  const total = await prisma.memberships.count({ where });
  const rows = await prisma.memberships.findMany({
    where,
    orderBy: orderByMap[query.sortBy],
    skip,
    take: query.limit,
    include: MEMBERSHIP_INCLUDE,
  });

  const balanceMap = await fetchBalanceMap(rows.map((r) => r.id));

  return {
    items: rows.map((ms) =>
      formatMembership(ms, gymToday, balanceMap.get(ms.id.toString()))
    ),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function listOwnMemberships(actor: AuthContext) {
  const member = await prisma.members.findUnique({
    where: { user_id: actor.userId },
    select: { id: true },
  });
  if (!member) {
    throw new NotFoundError("Member profile not found for this account");
  }

  const gymToday = getGymTodayDate();
  const rows = await prisma.memberships.findMany({
    where: { member_id: member.id },
    orderBy: { start_date: "desc" },
    include: MEMBERSHIP_INCLUDE,
  });
  const balanceMap = await fetchBalanceMap(rows.map((r) => r.id));

  return rows.map((ms) =>
    formatMembership(ms, gymToday, balanceMap.get(ms.id.toString()))
  );
}

export async function getMembershipById(
  membershipId: bigint,
  actor: AuthContext
) {
  const ms = await prisma.memberships.findUnique({
    where: { id: membershipId },
    include: MEMBERSHIP_INCLUDE,
  });
  if (!ms) {
    throw new NotFoundError("Membership not found");
  }

  await assertCanReadMemberSubscription(
    ms.member_id,
    ms.members.user_id,
    actor
  );

  const gymToday = getGymTodayDate();
  const balanceMap = await fetchBalanceMap([ms.id]);
  return formatMembership(ms, gymToday, balanceMap.get(ms.id.toString()));
}

export async function listExpiringMemberships(daysAhead = 7) {
  const rows = await prisma.v_expiring_memberships.findMany({
    where: {
      days_left: { lte: daysAhead },
    },
    orderBy: { end_date: "asc" },
  });

  return rows.map((r) => ({
    membershipId: r.membership_id?.toString() ?? null,
    memberId: r.member_id?.toString() ?? null,
    fullName: r.full_name,
    phone: r.phone,
    endDate: r.end_date,
    daysLeft: r.days_left,
    bucket: r.bucket,
  }));
}

export async function assignMembership(
  input: AssignMembershipInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const memberId = parseBigIntId(input.memberId, "member ID");
  const planId = parseBigIntId(input.planId, "plan ID");

  const member = await prisma.members.findUnique({
    where: { id: memberId },
    select: { id: true, manual_status: true },
  });
  if (!member) {
    throw new NotFoundError("Member not found");
  }

  const gymToday = getGymTodayDate();
  const startDate = input.startDate ? parseDateOnly(input.startDate) : gymToday;

  const { plan, offerId, finalPrice, isPriceOverridden } =
    await resolvePlanAndPrice(
      planId,
      input.offerId,
      startDate,
      input.priceOverride,
      actor
    );

  const endDate = input.endDate
    ? parseDateOnly(input.endDate)
    : addDaysToDate(startDate, plan.duration_days - 1);

  if (endDate < startDate) {
    throw new ValidationError("endDate must be on or after startDate");
  }

  const durationDays =
    Math.round((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1;

  try {
    const created = await prisma.$transaction(async (tx) => {
      const overlap = await tx.memberships.findFirst({
        where: {
          member_id: memberId,
          cancelled_at: null,
          start_date: { lte: endDate },
          end_date: { gte: startDate },
        },
        select: { id: true },
      });
      if (overlap) {
        throw new ConflictError(
          "Membership dates overlap with an existing active or scheduled membership"
        );
      }

      const ms = await tx.memberships.create({
        data: {
          member_id: memberId,
          plan_id: plan.id,
          offer_id: offerId,
          plan_name: plan.name,
          duration_days: durationDays,
          price_charged: finalPrice,
          start_date: startDate,
          end_date: endDate,
          created_by: actor.userId,
        },
      });

      await tx.membership_events.create({
        data: {
          membership_id: ms.id,
          event_type: "assigned",
          actor_id: actor.userId,
          details: {
            planId: plan.id.toString(),
            planName: plan.name,
            priceCharged: finalPrice,
            startDate: formatDateOnly(startDate),
            endDate: formatDateOnly(endDate),
          },
        },
      });

      if (isPriceOverridden) {
        await tx.membership_events.create({
          data: {
            membership_id: ms.id,
            event_type: "price_override",
            actor_id: actor.userId,
            details: {
              originalPlanPrice: plan.price.toString(),
              overriddenPrice: finalPrice,
            },
          },
        });
      }

      await recordAuditLog(tx, {
        actorId: actor.userId,
        action: "membership.assigned",
        entityType: "membership",
        entityId: ms.id.toString(),
        afterData: {
          memberId: memberId.toString(),
          planId: plan.id.toString(),
          priceCharged: finalPrice,
          startDate: formatDateOnly(startDate),
          endDate: formatDateOnly(endDate),
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return tx.memberships.findUniqueOrThrow({
        where: { id: ms.id },
        include: MEMBERSHIP_INCLUDE,
      });
    });

    const balanceMap = await fetchBalanceMap([created.id]);
    return formatMembership(
      created,
      gymToday,
      balanceMap.get(created.id.toString())
    );
  } catch (error) {
    handleOverlapConstraintError(error);
  }
}

export async function renewMembership(
  membershipId: bigint,
  input: RenewMembershipInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const previous = await prisma.memberships.findUnique({
    where: { id: membershipId },
  });
  if (!previous) {
    throw new NotFoundError("Membership to renew not found");
  }
  if (previous.cancelled_at) {
    throw new ValidationError("A cancelled membership cannot be renewed directly");
  }

  const gymToday = getGymTodayDate();
  const nextAfterPrev = addDaysToDate(previous.end_date, 1);
  const defaultStart = nextAfterPrev > gymToday ? nextAfterPrev : gymToday;
  const startDate = input.startDate
    ? parseDateOnly(input.startDate)
    : defaultStart;

  const targetPlanId = input.planId
    ? parseBigIntId(input.planId, "plan ID")
    : previous.plan_id;

  const { plan, offerId, finalPrice, isPriceOverridden } =
    await resolvePlanAndPrice(
      targetPlanId,
      input.offerId,
      startDate,
      input.priceOverride,
      actor
    );

  const endDate = addDaysToDate(startDate, plan.duration_days - 1);

  try {
    const renewed = await prisma.$transaction(async (tx) => {
      const overlap = await tx.memberships.findFirst({
        where: {
          member_id: previous.member_id,
          cancelled_at: null,
          start_date: { lte: endDate },
          end_date: { gte: startDate },
        },
        select: { id: true },
      });
      if (overlap) {
        throw new ConflictError(
          "Renewal dates overlap with an existing active or scheduled membership"
        );
      }

      const ms = await tx.memberships.create({
        data: {
          member_id: previous.member_id,
          plan_id: plan.id,
          offer_id: offerId,
          plan_name: plan.name,
          duration_days: plan.duration_days,
          price_charged: finalPrice,
          start_date: startDate,
          end_date: endDate,
          renewed_from_id: previous.id,
          created_by: actor.userId,
        },
      });

      await tx.membership_events.create({
        data: {
          membership_id: ms.id,
          event_type: "renewed",
          actor_id: actor.userId,
          details: {
            renewedFromId: previous.id.toString(),
            planId: plan.id.toString(),
            planName: plan.name,
            priceCharged: finalPrice,
            startDate: formatDateOnly(startDate),
            endDate: formatDateOnly(endDate),
          },
        },
      });

      if (isPriceOverridden) {
        await tx.membership_events.create({
          data: {
            membership_id: ms.id,
            event_type: "price_override",
            actor_id: actor.userId,
            details: {
              originalPlanPrice: plan.price.toString(),
              overriddenPrice: finalPrice,
            },
          },
        });
      }

      await recordAuditLog(tx, {
        actorId: actor.userId,
        action: "membership.renewed",
        entityType: "membership",
        entityId: ms.id.toString(),
        afterData: {
          renewedFromId: previous.id.toString(),
          memberId: previous.member_id.toString(),
          startDate: formatDateOnly(startDate),
          endDate: formatDateOnly(endDate),
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return tx.memberships.findUniqueOrThrow({
        where: { id: ms.id },
        include: MEMBERSHIP_INCLUDE,
      });
    });

    const balanceMap = await fetchBalanceMap([renewed.id]);
    return formatMembership(
      renewed,
      gymToday,
      balanceMap.get(renewed.id.toString())
    );
  } catch (error) {
    handleOverlapConstraintError(error);
  }
}

export async function extendMembership(
  membershipId: bigint,
  input: ExtendMembershipInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const existing = await prisma.memberships.findUnique({
    where: { id: membershipId },
  });
  if (!existing) {
    throw new NotFoundError("Membership not found");
  }
  if (existing.cancelled_at) {
    throw new ValidationError("A cancelled membership cannot be extended");
  }

  const nextEndDate = addDaysToDate(existing.end_date, input.extraDays);
  const nextDurationDays = existing.duration_days + input.extraDays;

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const ms = await tx.memberships.update({
        where: { id: membershipId },
        data: {
          end_date: nextEndDate,
          duration_days: nextDurationDays,
        },
        include: MEMBERSHIP_INCLUDE,
      });

      await tx.membership_events.create({
        data: {
          membership_id: membershipId,
          event_type: "extended",
          actor_id: actor.userId,
          details: {
            extraDays: input.extraDays,
            reason: input.reason,
            previousEndDate: formatDateOnly(existing.end_date),
            newEndDate: formatDateOnly(nextEndDate),
          },
        },
      });

      await recordAuditLog(tx, {
        actorId: actor.userId,
        action: "membership.extended",
        entityType: "membership",
        entityId: membershipId.toString(),
        beforeData: { endDate: formatDateOnly(existing.end_date) },
        afterData: {
          endDate: formatDateOnly(nextEndDate),
          extraDays: input.extraDays,
          reason: input.reason,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return ms;
    });

    const gymToday = getGymTodayDate();
    const balanceMap = await fetchBalanceMap([membershipId]);
    return formatMembership(
      updated,
      gymToday,
      balanceMap.get(membershipId.toString())
    );
  } catch (error) {
    handleOverlapConstraintError(error);
  }
}

export async function cancelMembership(
  membershipId: bigint,
  input: CancelMembershipInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const existing = await prisma.memberships.findUnique({
    where: { id: membershipId },
  });
  if (!existing) {
    throw new NotFoundError("Membership not found");
  }
  if (existing.cancelled_at) {
    throw new ValidationError("Membership is already cancelled");
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const ms = await tx.memberships.update({
      where: { id: membershipId },
      data: {
        cancelled_at: now,
        cancelled_by: actor.userId,
        cancel_reason: input.reason,
      },
      include: MEMBERSHIP_INCLUDE,
    });

    await tx.membership_events.create({
      data: {
        membership_id: membershipId,
        event_type: "cancelled",
        actor_id: actor.userId,
        details: { reason: input.reason },
      },
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "membership.cancelled",
      entityType: "membership",
      entityId: membershipId.toString(),
      afterData: { reason: input.reason },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return ms;
  });

  const gymToday = getGymTodayDate();
  const balanceMap = await fetchBalanceMap([membershipId]);
  return formatMembership(
    updated,
    gymToday,
    balanceMap.get(membershipId.toString())
  );
}

export async function freezeMembership(
  membershipId: bigint,
  input: FreezeMembershipInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const existing = await prisma.memberships.findUnique({
    where: { id: membershipId },
  });
  if (!existing) {
    throw new NotFoundError("Membership not found");
  }
  if (existing.cancelled_at) {
    throw new ValidationError("A cancelled membership cannot be frozen");
  }

  const gymToday = getGymTodayDate();
  const freezeStart = input.freezeStart
    ? parseDateOnly(input.freezeStart)
    : gymToday;
  const freezeEnd = input.freezeEnd ? parseDateOnly(input.freezeEnd) : null;

  try {
    const updated = await prisma.$transaction(async (tx) => {
      await tx.membership_freezes.create({
        data: {
          membership_id: membershipId,
          freeze_start: freezeStart,
          freeze_end: freezeEnd,
          reason: input.reason,
          created_by: actor.userId,
        },
      });

      await tx.membership_events.create({
        data: {
          membership_id: membershipId,
          event_type: "frozen",
          actor_id: actor.userId,
          details: {
            freezeStart: formatDateOnly(freezeStart),
            freezeEnd: freezeEnd ? formatDateOnly(freezeEnd) : null,
            reason: input.reason,
          },
        },
      });

      await recordAuditLog(tx, {
        actorId: actor.userId,
        action: "membership.frozen",
        entityType: "membership",
        entityId: membershipId.toString(),
        afterData: {
          freezeStart: formatDateOnly(freezeStart),
          freezeEnd: freezeEnd ? formatDateOnly(freezeEnd) : null,
          reason: input.reason,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return tx.memberships.findUniqueOrThrow({
        where: { id: membershipId },
        include: MEMBERSHIP_INCLUDE,
      });
    });

    const balanceMap = await fetchBalanceMap([membershipId]);
    return formatMembership(
      updated,
      gymToday,
      balanceMap.get(membershipId.toString())
    );
  } catch (error) {
    handleOverlapConstraintError(error);
  }
}

export async function unfreezeMembership(
  membershipId: bigint,
  input: UnfreezeMembershipInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const existing = await prisma.memberships.findUnique({
    where: { id: membershipId },
  });
  if (!existing) {
    throw new NotFoundError("Membership not found");
  }
  if (existing.cancelled_at) {
    throw new ValidationError("A cancelled membership cannot be unfrozen");
  }

  const gymToday = getGymTodayDate();
  const unfreezeDate = input.unfreezeDate
    ? parseDateOnly(input.unfreezeDate)
    : gymToday;

  const openFreeze = await prisma.membership_freezes.findFirst({
    where: {
      membership_id: membershipId,
      OR: [{ freeze_end: null }, { freeze_end: { gte: unfreezeDate } }],
    },
    orderBy: { freeze_start: "desc" },
  });

  if (!openFreeze) {
    throw new ValidationError("No active freeze found on this membership");
  }

  // freeze_end is inclusive in PostgreSQL (`daterange(freeze_start, freeze_end, '[]')` and `BETWEEN`).
  // So unfreezing on `unfreezeDate` means the last frozen day is `unfreezeDate - 1`
  // (`frozenDays = unfreezeDate - freeze_start`), and `end_date` + `duration_days` extend by `frozenDays`.
  // If the freeze started on/after `unfreezeDate` (0 elapsed days), remove the freeze row without extending.
  const sameDayOrFutureFreeze = openFreeze.freeze_start >= unfreezeDate;
  const freezeEndDay = addDaysToDate(unfreezeDate, -1);
  const frozenDays = sameDayOrFutureFreeze
    ? 0
    : Math.round(
        (unfreezeDate.getTime() - openFreeze.freeze_start.getTime()) / 86_400_000
      );

  const newEndDate =
    frozenDays > 0 ? addDaysToDate(existing.end_date, frozenDays) : existing.end_date;
  const newDurationDays = existing.duration_days + frozenDays;

  try {
    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM memberships WHERE id = ${membershipId} FOR UPDATE`;

      if (sameDayOrFutureFreeze) {
        await tx.membership_freezes.delete({
          where: { id: openFreeze.id },
        });
      } else {
        const overlap = await tx.memberships.findFirst({
          where: {
            id: { not: membershipId },
            member_id: existing.member_id,
            cancelled_at: null,
            start_date: { lte: newEndDate },
            end_date: { gte: existing.start_date },
          },
          select: { id: true },
        });
        if (overlap) {
          throw new AppError(
            "Extending membership end date on unfreeze overlaps with an existing membership",
            409,
            "MEMBERSHIP_OVERLAP"
          );
        }

        await tx.membership_freezes.update({
          where: { id: openFreeze.id },
          data: { freeze_end: freezeEndDay },
        });

        await tx.memberships.update({
          where: { id: membershipId },
          data: {
            end_date: newEndDate,
            duration_days: newDurationDays,
          },
        });
      }

      await tx.membership_events.create({
        data: {
          membership_id: membershipId,
          event_type: "unfrozen",
          actor_id: actor.userId,
          details: {
            unfreezeDate: formatDateOnly(unfreezeDate),
            freezeEnd: sameDayOrFutureFreeze ? null : formatDateOnly(freezeEndDay),
            frozenDays,
            previousEndDate: formatDateOnly(existing.end_date),
            newEndDate: formatDateOnly(newEndDate),
            removedZeroDayFreeze: sameDayOrFutureFreeze,
          },
        },
      });

      await recordAuditLog(tx, {
        actorId: actor.userId,
        action: "membership.unfrozen",
        entityType: "membership",
        entityId: membershipId.toString(),
        beforeData: {
          endDate: formatDateOnly(existing.end_date),
          durationDays: existing.duration_days,
        },
        afterData: {
          unfreezeDate: formatDateOnly(unfreezeDate),
          freezeEnd: sameDayOrFutureFreeze ? null : formatDateOnly(freezeEndDay),
          frozenDays,
          endDate: formatDateOnly(newEndDate),
          durationDays: newDurationDays,
          removedZeroDayFreeze: sameDayOrFutureFreeze,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return tx.memberships.findUniqueOrThrow({
        where: { id: membershipId },
        include: MEMBERSHIP_INCLUDE,
      });
    });

    const balanceMap = await fetchBalanceMap([membershipId]);
    return formatMembership(
      updated,
      gymToday,
      balanceMap.get(membershipId.toString())
    );
  } catch (error) {
    handleOverlapConstraintError(error);
  }
}
