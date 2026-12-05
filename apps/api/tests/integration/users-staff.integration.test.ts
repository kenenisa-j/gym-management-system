import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { AuthContext, requirePermission } from "@/lib/auth/guards";
import { signAccessToken } from "@/lib/security/tokens";
import {
  assignStaffRole,
  createStaff,
  listRolesWithPermissions,
  listStaff,
  listUsers,
  updateStaff,
  updateStaffStatus,
  updateUser,
} from "@/services/users-staff.service";
import {
  createStaffSchema,
  listStaffQuerySchema,
  listUsersQuerySchema,
} from "@/validators/users-staff";

const suffix = Math.floor(100000 + Math.random() * 899999);
const ownerPhone = `+251988${suffix}`;
const staffPhone = `+251987${suffix}`;
const staffEmail = `staff-${Date.now()}@example.com`;
const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };

let ownerActor: AuthContext;
let ownerToken: string;
const createdUserIds: bigint[] = [];

beforeAll(async () => {
  const ownerRole = await prisma.roles.findUniqueOrThrow({
    where: { code: "owner" },
    include: {
      role_permissions: { include: { permissions: true } },
    },
  });

  const ownerUser = await prisma.users.create({
    data: {
      role_id: ownerRole.id,
      full_name: "Test Gym Owner",
      phone: ownerPhone,
      status: "active",
      activated_at: new Date(),
      password_hash: "test-placeholder-hash",
    },
  });
  createdUserIds.push(ownerUser.id);

  await prisma.staff_profiles.create({
    data: {
      user_id: ownerUser.id,
      job_title: "Owner",
      employment_status: "active",
    },
  });

  // Create an active refresh token so requireAuth session check passes
  const ownerSession = await prisma.refresh_tokens.create({
    data: {
      user_id: ownerUser.id,
      token_hash: `test-owner-session-${Date.now()}`,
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
});

afterAll(async () => {
  for (const userId of createdUserIds.reverse()) {
    try {
      await prisma.refresh_tokens.deleteMany({ where: { user_id: userId } });
      await prisma.trainers.deleteMany({ where: { user_id: userId } });
      await prisma.staff_profiles.deleteMany({ where: { user_id: userId } });
      await prisma.users.deleteMany({ where: { id: userId } });
    } catch {
      // audit_logs is append-only and may retain FK reference
    }
  }
  await prisma.$disconnect();
});

describe("Users and Staff Management integration (PostgreSQL)", () => {
  let staffUserId: bigint;

  it("allows owner with staff.manage permission and creates staff + prevents duplicates", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/staff", {
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    const auth = await requirePermission(req, "staff.manage");
    expect(auth.role).toBe("owner");

    const input = createStaffSchema.parse({
      fullName: "Hanna Kebede",
      phone: staffPhone,
      email: staffEmail,
      roleCode: "receptionist",
      jobTitle: "Front Desk Lead",
      employmentStatus: "active",
    });

    const created = await createStaff(input, ownerActor, meta);
    staffUserId = BigInt(created.id);
    createdUserIds.push(staffUserId);

    expect(created.role.code).toBe("receptionist");
    expect(created.staffProfile?.jobTitle).toBe("Front Desk Lead");
    expect(created.activatedAt).toBeNull();

    // Duplicate phone/email must fail
    await expect(createStaff(input, ownerActor, meta)).rejects.toThrow(
      /already exists/i
    );
  });

  it("prevents non-owner from assigning or creating owner accounts", async () => {
    const adminActor: AuthContext = {
      userId: BigInt(9999999),
      role: "admin",
      permissions: new Set(["staff.manage"]),
      fullName: "Simulated Admin",
      preferredLanguage: "en",
    };

    const input = createStaffSchema.parse({
      fullName: "Unauthorized Owner",
      phone: `+251986${suffix}`,
      roleCode: "owner",
    });

    await expect(createStaff(input, adminActor, meta)).rejects.toThrow(
      /only an owner/i
    );
  });

  it("paginates, searches, and filters users and staff", async () => {
    const usersRes = await listUsers(
      listUsersQuerySchema.parse({ search: "Hanna", role: "receptionist" })
    );
    expect(usersRes.total).toBeGreaterThanOrEqual(1);
    expect(usersRes.items.some((u) => u.id === staffUserId.toString())).toBe(
      true
    );

    const staffRes = await listStaff(
      listStaffQuerySchema.parse({ search: staffPhone, employmentStatus: "active" })
    );
    expect(staffRes.total).toBe(1);
    expect(staffRes.items[0]?.id).toBe(staffUserId.toString());
  });

  it("updates user & staff profile and assigns trainer role (creating trainers row)", async () => {
    const updatedUser = await updateUser(
      staffUserId,
      { fullName: "Hanna Kebede Updated", preferredLanguage: "am" },
      ownerActor,
      meta
    );
    expect(updatedUser.fullName).toBe("Hanna Kebede Updated");
    expect(updatedUser.preferredLanguage).toBe("am");

    const roleUpdated = await assignStaffRole(
      staffUserId,
      { roleCode: "trainer", reason: "Certified coach" },
      ownerActor,
      meta
    );
    expect(roleUpdated.role.code).toBe("trainer");
    expect(roleUpdated.staffProfile?.trainer).not.toBeNull();

    const staffUpdated = await updateStaff(
      staffUserId,
      {
        jobTitle: "Personal Trainer",
        trainerProfile: { specialization: "Strength & Conditioning" },
      },
      ownerActor,
      meta
    );
    expect(staffUpdated.staffProfile?.trainer?.specialization).toBe(
      "Strength & Conditioning"
    );
  });

  it("prevents self-deactivation, revokes sessions on deactivation, and writes audit logs", async () => {
    await expect(
      updateStaffStatus(
        ownerActor.userId,
        { status: "disabled" },
        ownerActor,
        meta
      )
    ).rejects.toThrow(/cannot deactivate your own/i);

    await prisma.refresh_tokens.create({
      data: {
        user_id: staffUserId,
        token_hash: `test-staff-session-${Date.now()}`,
        expires_at: new Date(Date.now() + 86_400_000),
      },
    });

    const disabled = await updateStaffStatus(
      staffUserId,
      { status: "disabled", reason: "Contract ended" },
      ownerActor,
      meta
    );
    expect(disabled.status).toBe("disabled");
    expect(disabled.staffProfile?.employmentStatus).toBe("terminated");
    expect(disabled.staffProfile?.trainer?.isActive).toBe(false);

    const activeTokens = await prisma.refresh_tokens.count({
      where: { user_id: staffUserId, revoked_at: null },
    });
    expect(activeTokens).toBe(0);

    const auditCount = await prisma.audit_logs.count({
      where: {
        entity_id: staffUserId.toString(),
        action: { in: ["staff.created", "staff.role_assigned", "staff.status_updated"] },
      },
    });
    expect(auditCount).toBe(3);
  });

  it("lists all 5 seeded roles with their permissions", async () => {
    const roles = await listRolesWithPermissions();
    expect(roles.length).toBe(5);
    const owner = roles.find((r) => r.code === "owner");
    expect(owner?.permissions.length).toBe(28);
  });
});
