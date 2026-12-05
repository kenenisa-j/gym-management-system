import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { AuthContext } from "@/lib/auth/guards";
import {
  activateMember,
  createMemberNote,
  deactivateMember,
  getMemberById,
  getMemberHistory,
  getOwnMemberProfile,
  listMemberNotes,
  listMembers,
  registerMemberByStaff,
  updateMember,
} from "@/services/members.service";
import {
  createMemberSchema,
  listMembersQuerySchema,
} from "@/validators/members";

const suffix = Math.floor(100000 + Math.random() * 899999);
const staffPhone = `+251977${suffix}`;
const trainerPhone = `+251976${suffix}`;
const memberPhone = `+251975${suffix}`;
const memberEmail = `member-${Date.now()}@example.com`;
const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };

let receptionistActor: AuthContext;
let trainerActor: AuthContext;
const createdUserIds: bigint[] = [];
const createdMemberIds: bigint[] = [];

beforeAll(async () => {
  const receptionistRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "receptionist" },
    include: { role_permissions: { include: { permissions: true } } },
  });
  const trainerRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "trainer" },
    include: { role_permissions: { include: { permissions: true } } },
  });

  const recUser = await prisma.users.create({
    data: {
      role_id: receptionistRole.id,
      full_name: "Test Receptionist",
      phone: staffPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  createdUserIds.push(recUser.id);
  await prisma.staff_profiles.create({
    data: { user_id: recUser.id, job_title: "Receptionist" },
  });

  receptionistActor = {
    userId: recUser.id,
    role: "receptionist",
    permissions: new Set(
      receptionistRole.role_permissions.map((rp) => rp.permissions.code)
    ),
    fullName: recUser.full_name,
    preferredLanguage: "en",
  };

  const trUser = await prisma.users.create({
    data: {
      role_id: trainerRole.id,
      full_name: "Test Trainer",
      phone: trainerPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  createdUserIds.push(trUser.id);
  await prisma.staff_profiles.create({
    data: { user_id: trUser.id, job_title: "Coach" },
  });
  await prisma.trainers.create({
    data: { user_id: trUser.id, specialization: "General Fitness" },
  });

  trainerActor = {
    userId: trUser.id,
    role: "trainer",
    permissions: new Set(
      trainerRole.role_permissions.map((rp) => rp.permissions.code)
    ),
    fullName: trUser.full_name,
    preferredLanguage: "en",
  };
});

afterAll(async () => {
  for (const memberId of createdMemberIds.reverse()) {
    try {
      await prisma.member_notes.deleteMany({ where: { member_id: memberId } });
      await prisma.members.deleteMany({ where: { id: memberId } });
    } catch {
      // ignore FK constraints from append-only logs
    }
  }
  for (const userId of createdUserIds.reverse()) {
    try {
      await prisma.refresh_tokens.deleteMany({ where: { user_id: userId } });
      await prisma.trainers.deleteMany({ where: { user_id: userId } });
      await prisma.staff_profiles.deleteMany({ where: { user_id: userId } });
      await prisma.users.deleteMany({ where: { id: userId } });
    } catch {
      // ignore FK constraints from append-only audit_logs
    }
  }
  await prisma.$disconnect();
});

describe("Members Management integration (PostgreSQL)", () => {
  let memberId: bigint;
  let memberUserId: bigint;
  let memberActor: AuthContext;

  it("registers a new member, generates membership code, and prevents duplicates", async () => {
    const input = createMemberSchema.parse({
      fullName: "Yohannes Bekele",
      phone: memberPhone,
      email: memberEmail,
      gender: "male",
      dateOfBirth: "1995-03-10",
      address: "Bole, Addis Ababa",
      emergencyContactName: "Marta Bekele",
      emergencyContactPhone: "+251911223344",
    });

    const created = await registerMemberByStaff(input, receptionistActor, meta);
    memberId = BigInt(created.id);
    memberUserId = BigInt(created.userId);
    createdMemberIds.push(memberId);
    createdUserIds.push(memberUserId);

    memberActor = {
      userId: memberUserId,
      role: "member",
      permissions: new Set(),
      fullName: created.fullName,
      preferredLanguage: "en",
    };

    expect(created.membershipCode).toMatch(/^GYM-\d{6}$/);
    expect(created.computedStatus).toBe("expired");
    expect(created.neverHadMembership).toBe(true);

    await expect(
      registerMemberByStaff(input, receptionistActor, meta)
    ).rejects.toThrow(/already exists/i);
  });

  it("searches, filters, and paginates members", async () => {
    const res = await listMembers(
      listMembersQuerySchema.parse({
        search: "Yohannes",
        gender: "male",
        status: "expired",
      }),
      receptionistActor
    );

    expect(res.total).toBeGreaterThanOrEqual(1);
    expect(res.items.some((m) => m.id === memberId.toString())).toBe(true);
  });

  it("enforces trainer ownership and allows member self-profile access", async () => {
    // Unassigned trainer cannot view member
    await expect(getMemberById(memberId, trainerActor)).rejects.toThrow(
      /assigned/i
    );

    // Member can view their own profile
    const own = await getOwnMemberProfile(memberActor);
    expect(own.id).toBe(memberId.toString());

    // Receptionist can view full profile & history
    const profile = await getMemberById(memberId, receptionistActor);
    expect(profile.phone).toBe(memberPhone);

    const history = await getMemberHistory(memberId, receptionistActor);
    expect(history.memberId).toBe(memberId.toString());
  });

  it("updates member details", async () => {
    const updated = await updateMember(
      memberId,
      {
        fullName: "Yohannes Bekele Updated",
        address: "Kazanchis, Addis Ababa",
        preferredLanguage: "am",
      },
      receptionistActor,
      meta
    );

    expect(updated.fullName).toBe("Yohannes Bekele Updated");
    expect(updated.address).toBe("Kazanchis, Addis Ababa");
    expect(updated.preferredLanguage).toBe("am");
  });

  it("deactivates and reactivates a member and revokes active sessions", async () => {
    await prisma.refresh_tokens.create({
      data: {
        user_id: memberUserId,
        token_hash: `test-member-session-${Date.now()}`,
        expires_at: new Date(Date.now() + 86_400_000),
      },
    });

    const deactivated = await deactivateMember(
      memberId,
      { reason: "Requested account closure" },
      receptionistActor,
      meta
    );
    expect(deactivated.accountStatus).toBe("disabled");
    expect(deactivated.manualStatus).toBe("inactive");
    expect(deactivated.computedStatus).toBe("inactive");

    const openSessions = await prisma.refresh_tokens.count({
      where: { user_id: memberUserId, revoked_at: null },
    });
    expect(openSessions).toBe(0);

    const reactivated = await activateMember(memberId, receptionistActor, meta);
    expect(reactivated.accountStatus).toBe("active");
    expect(reactivated.manualStatus).toBe("none");
  });

  it("manages member notes with private note permission enforcement and logs audit trail", async () => {
    // Receptionist does not have members.private_notes
    await expect(
      createMemberNote(
        memberId,
        { body: "Private note", isPrivate: true },
        receptionistActor,
        meta
      )
    ).rejects.toThrow(/permission/i);

    // Non-private note is allowed with members.write
    const publicNote = await createMemberNote(
      memberId,
      { body: "Completed orientation", isPrivate: false },
      receptionistActor,
      meta
    );
    expect(publicNote.isPrivate).toBe(false);

    const memberVisibleNotes = await listMemberNotes(memberId, memberActor);
    expect(memberVisibleNotes.length).toBe(1);

    const auditCount = await prisma.audit_logs.count({
      where: {
        entity_id: memberId.toString(),
        action: { in: ["member.created", "member.updated", "member.status_updated"] },
      },
    });
    expect(auditCount).toBeGreaterThanOrEqual(4);
  });
});
