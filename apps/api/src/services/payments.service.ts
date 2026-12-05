import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors/app-error";
import { ClientMetadata } from "@/lib/http/request";
import { recordAuditLog } from "@/lib/audit/audit-log";
import { fromCents, toCents } from "@/lib/utils/money";
import { parseBigIntId } from "@/validators/users-staff";
import {
  AttachPaymentReceiptInput,
  CreateRefundInput,
  ListPaymentsQuery,
  ListRefundsQuery,
  RecordPaymentInput,
  VoidPaymentInput,
} from "@/validators/payments";

const PAYMENT_INCLUDE = {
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
  memberships: {
    select: {
      id: true,
      plan_name: true,
      price_charged: true,
      start_date: true,
      end_date: true,
    },
  },
  trainers: {
    select: {
      id: true,
      staff_profiles: {
        select: { users: { select: { full_name: true } } },
      },
    },
  },
  users_payments_recorded_byTousers: {
    select: { id: true, full_name: true },
  },
  users_payments_verified_byTousers: {
    select: { id: true, full_name: true },
  },
  users_payments_voided_byTousers: {
    select: { id: true, full_name: true },
  },
  payment_attachments: {
    orderBy: { created_at: "desc" },
    select: {
      id: true,
      file_url: true,
      mime_type: true,
      created_at: true,
    },
  },
  refunds: {
    orderBy: { created_at: "desc" },
    select: {
      id: true,
      amount: true,
      reason: true,
      approved_by: true,
      created_at: true,
      users: { select: { id: true, full_name: true } },
    },
  },
} satisfies Prisma.paymentsInclude;

type PaymentWithRelations = Prisma.paymentsGetPayload<{
  include: typeof PAYMENT_INCLUDE;
}>;

function formatPayment(p: PaymentWithRelations) {
  const amountCents = toCents(p.amount);
  const refundedCents = p.refunds.reduce(
    (sum, r) => sum + toCents(r.amount),
    BigInt(0)
  );
  const refundableCents =
    p.status === "verified" && amountCents > refundedCents
      ? amountCents - refundedCents
      : BigInt(0);

  return {
    id: p.id.toString(),
    receiptNo: p.receipt_no.toString(),
    memberId: p.member_id?.toString() ?? null,
    memberName: p.members?.users_members_user_idTousers.full_name ?? null,
    membershipCode: p.members?.membership_code ?? null,
    membershipId: p.membership_id?.toString() ?? null,
    planName: p.memberships?.plan_name ?? null,
    trainerId: p.trainer_id?.toString() ?? null,
    trainerName: p.trainers?.staff_profiles.users.full_name ?? null,
    paymentType: p.payment_type,
    method: p.method,
    status: p.status,
    amount: fromCents(amountCents),
    refundedAmount: fromCents(refundedCents),
    refundableAmount: fromCents(refundableCents),
    currency: "ETB",
    paidAt: p.paid_at,
    referenceNo: p.reference_no,
    note: p.note,
    recordedBy: {
      id: p.users_payments_recorded_byTousers.id.toString(),
      fullName: p.users_payments_recorded_byTousers.full_name,
    },
    verifiedBy: p.users_payments_verified_byTousers
      ? {
          id: p.users_payments_verified_byTousers.id.toString(),
          fullName: p.users_payments_verified_byTousers.full_name,
        }
      : null,
    verifiedAt: p.verified_at,
    voidedBy: p.users_payments_voided_byTousers
      ? {
          id: p.users_payments_voided_byTousers.id.toString(),
          fullName: p.users_payments_voided_byTousers.full_name,
        }
      : null,
    voidedAt: p.voided_at,
    voidReason: p.void_reason,
    attachments: p.payment_attachments.map((a) => ({
      id: a.id.toString(),
      fileUrl: a.file_url,
      mimeType: a.mime_type,
      createdAt: a.created_at,
    })),
    refunds: p.refunds.map((r) => ({
      id: r.id.toString(),
      amount: fromCents(toCents(r.amount)),
      reason: r.reason,
      approvedBy: {
        id: r.users.id.toString(),
        fullName: r.users.full_name,
      },
      createdAt: r.created_at,
    })),
    createdAt: p.created_at,
  };
}

function hasStaffPaymentReadAccess(actor: AuthContext): boolean {
  return (
    actor.permissions.has("payments.record") ||
    actor.permissions.has("payments.verify") ||
    actor.permissions.has("payments.void") ||
    actor.permissions.has("payments.refund") ||
    actor.permissions.has("finance.view")
  );
}

export async function listPayments(query: ListPaymentsQuery) {
  const where: Prisma.paymentsWhereInput = {};

  if (query.memberId) {
    where.member_id = parseBigIntId(query.memberId, "member ID");
  }
  if (query.membershipId) {
    where.membership_id = parseBigIntId(query.membershipId, "membership ID");
  }
  if (query.status) {
    where.status = query.status;
  }
  if (query.method) {
    where.method = query.method;
  }
  if (query.paymentType) {
    where.payment_type = query.paymentType;
  }
  if (query.search) {
    const term = query.search.trim();
    const MAX_PG_BIGINT = BigInt("9223372036854775807");
    let numeric: bigint | null = null;
    if (/^\d{1,19}$/.test(term)) {
      const parsed = BigInt(term);
      if (parsed > BigInt(0) && parsed <= MAX_PG_BIGINT) {
        numeric = parsed;
      }
    }
    where.OR = [
      ...(numeric !== null ? [{ receipt_no: numeric }] : []),
      { reference_no: { contains: term, mode: "insensitive" } },
      { note: { contains: term, mode: "insensitive" } },
      {
        members: {
          users_members_user_idTousers: {
            full_name: { contains: term, mode: "insensitive" },
          },
        },
      },
    ];
  }

  const orderByMap: Record<
    ListPaymentsQuery["sortBy"],
    Prisma.paymentsOrderByWithRelationInput
  > = {
    paidAt: { paid_at: query.sortOrder },
    createdAt: { created_at: query.sortOrder },
    amount: { amount: query.sortOrder },
    receiptNo: { receipt_no: query.sortOrder },
  };

  const skip = (query.page - 1) * query.limit;
  const total = await prisma.payments.count({ where });
  const rows = await prisma.payments.findMany({
    where,
    orderBy: orderByMap[query.sortBy],
    skip,
    take: query.limit,
    include: PAYMENT_INCLUDE,
  });

  return {
    items: rows.map(formatPayment),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function listOwnPayments(actor: AuthContext) {
  const member = await prisma.members.findUnique({
    where: { user_id: actor.userId },
    select: { id: true },
  });
  if (!member) {
    throw new NotFoundError("Member profile not found for this account");
  }

  const rows = await prisma.payments.findMany({
    where: { member_id: member.id },
    orderBy: { paid_at: "desc" },
    include: PAYMENT_INCLUDE,
  });

  return rows.map(formatPayment);
}

export async function getPaymentById(paymentId: bigint, actor: AuthContext) {
  const payment = await prisma.payments.findUnique({
    where: { id: paymentId },
    include: PAYMENT_INCLUDE,
  });
  if (!payment) {
    throw new NotFoundError("Payment not found");
  }

  const isOwnerMember = payment.members?.user_id === actor.userId;
  if (!isOwnerMember && !hasStaffPaymentReadAccess(actor)) {
    throw new ForbiddenError("You do not have permission to view this payment");
  }

  return formatPayment(payment);
}

export async function getPaymentReceipt(paymentId: bigint, actor: AuthContext) {
  const payment = await getPaymentById(paymentId, actor);
  const gym = await prisma.gym_settings.findUnique({
    where: { id: 1 },
    select: {
      gym_name: true,
      phone: true,
      email: true,
      address: true,
      currency: true,
    },
  });

  let membershipBalance = null;
  if (payment.membershipId) {
    const bal = await prisma.v_membership_balance.findFirst({
      where: { membership_id: BigInt(payment.membershipId) },
    });
    if (bal) {
      membershipBalance = {
        priceCharged: bal.price_charged,
        prepaidAmount: bal.prepaid_amount,
        collected: bal.collected,
        awaitingVerification: bal.awaiting_verification,
        outstanding: bal.outstanding,
        notYetPaid: bal.not_yet_paid,
      };
    }
  }

  return {
    receiptNo: payment.receiptNo,
    issuedAt: payment.paidAt,
    status: payment.status,
    gym: gym
      ? {
          name: gym.gym_name,
          phone: gym.phone,
          email: gym.email,
          address: gym.address,
          currency: gym.currency,
        }
      : { name: "Gym Management System", currency: "ETB" },
    payment,
    membershipBalance,
  };
}

export async function recordPayment(
  input: RecordPaymentInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  if (input.verifyImmediately && !actor.permissions.has("payments.verify")) {
    throw new ForbiddenError(
      "You do not have permission to verify payments immediately"
    );
  }

  const memberId = input.memberId
    ? parseBigIntId(input.memberId, "member ID")
    : null;
  const membershipId = input.membershipId
    ? parseBigIntId(input.membershipId, "membership ID")
    : null;
  const trainerId = input.trainerId
    ? parseBigIntId(input.trainerId, "trainer ID")
    : null;
  const amountCents = toCents(input.amount);

  if (memberId) {
    const member = await prisma.members.findUnique({
      where: { id: memberId },
      select: { id: true },
    });
    if (!member) {
      throw new NotFoundError("Member not found");
    }
  }

  if (trainerId) {
    const trainer = await prisma.trainers.findUnique({
      where: { id: trainerId },
      select: { id: true },
    });
    if (!trainer) {
      throw new NotFoundError("Trainer not found");
    }
  }

  if (input.referenceNo) {
    const duplicateRef = await prisma.payments.findFirst({
      where: {
        method: input.method,
        reference_no: input.referenceNo,
        status: { not: "voided" },
      },
      select: { id: true },
    });
    if (duplicateRef) {
      throw new ConflictError(
        "A non-voided payment with this method and reference number already exists"
      );
    }
  }

  const now = new Date();
  const status = input.verifyImmediately ? "verified" : "pending";

  const created = await prisma.$transaction(async (tx) => {
    if (membershipId) {
      await tx.$queryRaw`SELECT id FROM memberships WHERE id = ${membershipId} FOR UPDATE`;

      const ms = await tx.memberships.findUnique({
        where: { id: membershipId },
        select: {
          id: true,
          member_id: true,
          price_charged: true,
          prepaid_amount: true,
          cancelled_at: true,
        },
      });

      if (!ms) {
        throw new NotFoundError("Membership not found");
      }
      if (memberId && ms.member_id !== memberId) {
        throw new ValidationError(
          "Membership does not belong to the specified member"
        );
      }
      if (ms.cancelled_at) {
        throw new ValidationError(
          "Cannot record payment for a cancelled membership"
        );
      }

      if (input.paymentType === "membership") {
        const existingPayments = await tx.payments.findMany({
          where: {
            membership_id: membershipId,
            payment_type: "membership",
            status: { not: "voided" },
          },
          include: { refunds: { select: { amount: true } } },
        });

        const netCommittedCents = existingPayments.reduce((acc, pay) => {
          const payCents = toCents(pay.amount);
          const refCents = pay.refunds.reduce(
            (rAcc, r) => rAcc + toCents(r.amount),
            BigInt(0)
          );
          return acc + (payCents - refCents);
        }, toCents(ms.prepaid_amount));

        const priceChargedCents = toCents(ms.price_charged);
        const remainingCents = priceChargedCents - netCommittedCents;

        if (amountCents > remainingCents) {
          throw new ValidationError(
            `Payment amount (${fromCents(amountCents)} ETB) exceeds remaining membership balance (${fromCents(remainingCents > BigInt(0) ? remainingCents : BigInt(0))} ETB)`
          );
        }
      }
    }

    const payment = await tx.payments.create({
      data: {
        // Trigger `payments_receipt` overwrites this placeholder with gapless receipt_no
        receipt_no: BigInt(0),
        member_id: memberId,
        membership_id: membershipId,
        trainer_id: trainerId,
        payment_type: input.paymentType,
        method: input.method,
        status,
        amount: fromCents(amountCents),
        paid_at: now,
        reference_no: input.referenceNo ?? null,
        note: input.note ?? null,
        recorded_by: actor.userId,
        ...(status === "verified"
          ? { verified_by: actor.userId, verified_at: now }
          : {}),
      },
      include: PAYMENT_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action:
        status === "verified" ? "payment.recorded_and_verified" : "payment.recorded",
      entityType: "payment",
      entityId: payment.id.toString(),
      afterData: {
        receiptNo: payment.receipt_no.toString(),
        paymentType: payment.payment_type,
        method: payment.method,
        status: payment.status,
        amount: fromCents(amountCents),
        membershipId: membershipId?.toString() ?? null,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return payment;
  });

  return formatPayment(created);
}

export async function verifyPayment(
  paymentId: bigint,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM payments WHERE id = ${paymentId} FOR UPDATE`;

    const existing = await tx.payments.findUnique({
      where: { id: paymentId },
    });
    if (!existing) {
      throw new NotFoundError("Payment not found");
    }
    if (existing.status === "verified") {
      throw new ConflictError("Payment is already verified");
    }
    if (existing.status === "voided") {
      throw new ConflictError("Voided payments cannot be verified");
    }

    const payment = await tx.payments.update({
      where: { id: paymentId },
      data: {
        status: "verified",
        verified_by: actor.userId,
        verified_at: now,
      },
      include: PAYMENT_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "payment.verified",
      entityType: "payment",
      entityId: paymentId.toString(),
      beforeData: { status: existing.status },
      afterData: {
        status: "verified",
        receiptNo: payment.receipt_no.toString(),
        amount: payment.amount.toString(),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return payment;
  });

  return formatPayment(updated);
}

export async function voidPayment(
  paymentId: bigint,
  input: VoidPaymentInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const initial = await prisma.payments.findUnique({
    where: { id: paymentId },
    select: { status: true },
  });
  if (!initial) {
    throw new NotFoundError("Payment not found");
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM payments WHERE id = ${paymentId} FOR UPDATE`;

    const existing = await tx.payments.findUnique({
      where: { id: paymentId },
      include: { refunds: { select: { id: true } } },
    });
    if (!existing) {
      throw new NotFoundError("Payment not found");
    }
    if (existing.status === "voided") {
      throw new ConflictError("Payment is already voided");
    }
    if (existing.status !== initial.status) {
      throw new ConflictError(
        "Payment status changed concurrently; please refresh and retry"
      );
    }
    if (existing.refunds.length > 0) {
      throw new ConflictError("A payment with refunds cannot be voided");
    }

    const payment = await tx.payments.update({
      where: { id: paymentId },
      data: {
        status: "voided",
        voided_by: actor.userId,
        voided_at: now,
        void_reason: input.reason,
      },
      include: PAYMENT_INCLUDE,
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "payment.voided",
      entityType: "payment",
      entityId: paymentId.toString(),
      beforeData: { status: existing.status },
      afterData: {
        status: "voided",
        reason: input.reason,
        receiptNo: payment.receipt_no.toString(),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return payment;
  });

  return formatPayment(updated);
}

export async function attachPaymentReceipt(
  paymentId: bigint,
  input: AttachPaymentReceiptInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const payment = await prisma.payments.findUnique({
    where: { id: paymentId },
    select: { id: true },
  });
  if (!payment) {
    throw new NotFoundError("Payment not found");
  }

  const attachment = await prisma.$transaction(async (tx) => {
    const created = await tx.payment_attachments.create({
      data: {
        payment_id: paymentId,
        file_url: input.fileUrl,
        mime_type: input.mimeType,
        uploaded_by: actor.userId,
      },
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "payment.attachment_added",
      entityType: "payment",
      entityId: paymentId.toString(),
      afterData: { attachmentId: created.id.toString(), mimeType: input.mimeType },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return created;
  });

  return {
    id: attachment.id.toString(),
    paymentId: attachment.payment_id.toString(),
    fileUrl: attachment.file_url,
    mimeType: attachment.mime_type,
    createdAt: attachment.created_at,
  };
}

// =====================================================================
// REFUNDS
// =====================================================================

export async function listRefunds(query: ListRefundsQuery) {
  const where: Prisma.refundsWhereInput = {};
  if (query.paymentId) {
    where.payment_id = parseBigIntId(query.paymentId, "payment ID");
  }
  if (query.memberId) {
    where.payments = {
      member_id: parseBigIntId(query.memberId, "member ID"),
    };
  }

  const skip = (query.page - 1) * query.limit;
  const total = await prisma.refunds.count({ where });
  const rows = await prisma.refunds.findMany({
    where,
    orderBy: { created_at: "desc" },
    skip,
    take: query.limit,
    include: {
      users: { select: { id: true, full_name: true } },
      payments: {
        select: {
          id: true,
          receipt_no: true,
          member_id: true,
          membership_id: true,
          method: true,
          amount: true,
        },
      },
    },
  });

  return {
    items: rows.map((r) => ({
      id: r.id.toString(),
      paymentId: r.payment_id.toString(),
      receiptNo: r.payments.receipt_no.toString(),
      memberId: r.payments.member_id?.toString() ?? null,
      membershipId: r.payments.membership_id?.toString() ?? null,
      paymentAmount: fromCents(toCents(r.payments.amount)),
      amount: fromCents(toCents(r.amount)),
      currency: "ETB",
      reason: r.reason,
      approvedBy: {
        id: r.users.id.toString(),
        fullName: r.users.full_name,
      },
      createdAt: r.created_at,
    })),
    total,
    page: query.page,
    limit: query.limit,
  };
}

export async function listOwnRefunds(actor: AuthContext) {
  const member = await prisma.members.findUnique({
    where: { user_id: actor.userId },
    select: { id: true },
  });
  if (!member) {
    throw new NotFoundError("Member profile not found for this account");
  }

  const rows = await prisma.refunds.findMany({
    where: { payments: { member_id: member.id } },
    orderBy: { created_at: "desc" },
    include: {
      users: { select: { id: true, full_name: true } },
      payments: {
        select: { id: true, receipt_no: true, amount: true, method: true },
      },
    },
  });

  return rows.map((r) => ({
    id: r.id.toString(),
    paymentId: r.payment_id.toString(),
    receiptNo: r.payments.receipt_no.toString(),
    paymentAmount: fromCents(toCents(r.payments.amount)),
    amount: fromCents(toCents(r.amount)),
    currency: "ETB",
    reason: r.reason,
    approvedBy: {
      id: r.users.id.toString(),
      fullName: r.users.full_name,
    },
    createdAt: r.created_at,
  }));
}

export async function createRefund(
  input: CreateRefundInput,
  actor: AuthContext,
  meta: ClientMetadata
) {
  const paymentId = parseBigIntId(input.paymentId, "payment ID");
  const refundCents = toCents(input.amount);

  const created = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM payments WHERE id = ${paymentId} FOR UPDATE`;

    const payment = await tx.payments.findUnique({
      where: { id: paymentId },
      include: { refunds: { select: { amount: true } } },
    });

    if (!payment) {
      throw new NotFoundError("Payment not found");
    }
    if (payment.status !== "verified") {
      throw new ValidationError(
        `Only verified payments can be refunded (current status: ${payment.status})`
      );
    }

    const paymentCents = toCents(payment.amount);
    const alreadyRefundedCents = payment.refunds.reduce(
      (sum, r) => sum + toCents(r.amount),
      BigInt(0)
    );
    const remainingCents = paymentCents - alreadyRefundedCents;

    if (refundCents > remainingCents) {
      throw new ValidationError(
        `Refund amount (${fromCents(refundCents)} ETB) exceeds remaining refundable amount (${fromCents(remainingCents)} ETB)`
      );
    }

    const refund = await tx.refunds.create({
      data: {
        payment_id: paymentId,
        amount: fromCents(refundCents),
        reason: input.reason,
        approved_by: actor.userId,
      },
      include: {
        users: { select: { id: true, full_name: true } },
      },
    });

    await recordAuditLog(tx, {
      actorId: actor.userId,
      action: "refund.created",
      entityType: "refund",
      entityId: refund.id.toString(),
      afterData: {
        paymentId: paymentId.toString(),
        receiptNo: payment.receipt_no.toString(),
        amount: fromCents(refundCents),
        reason: input.reason,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { refund, payment };
  });

  return {
    id: created.refund.id.toString(),
    paymentId: created.refund.payment_id.toString(),
    receiptNo: created.payment.receipt_no.toString(),
    amount: fromCents(refundCents),
    currency: "ETB",
    reason: created.refund.reason,
    approvedBy: {
      id: created.refund.users.id.toString(),
      fullName: created.refund.users.full_name,
    },
    createdAt: created.refund.created_at,
  };
}
