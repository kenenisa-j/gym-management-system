import { describe, it, expect } from "vitest";
import {
  createMemberNoteSchema,
  createMemberSchema,
  listMembersQuerySchema,
  updateMemberSchema,
  updateMemberStatusSchema,
} from "@/validators/members";

describe("Members validators", () => {
  it("applies defaults for member list queries", () => {
    const query = listMembersQuerySchema.parse({});
    expect(query.page).toBe(1);
    expect(query.limit).toBe(20);
    expect(query.sortBy).toBe("createdAt");
    expect(query.sortOrder).toBe("desc");
  });

  it("normalizes Ethiopian phone numbers and validates DOB format", () => {
    const parsed = createMemberSchema.parse({
      fullName: "Selamawit Tadesse",
      phone: "0912345678",
      email: "SELAM@GYM.ET",
      gender: "female",
      dateOfBirth: "1998-05-14",
      emergencyContactPhone: "0911001122",
    });

    expect(parsed.phone).toBe("+251912345678");
    expect(parsed.email).toBe("selam@gym.et");
    expect(parsed.emergencyContactPhone).toBe("+251911001122");

    expect(() =>
      createMemberSchema.parse({
        fullName: "Bad DOB",
        phone: "+251912345678",
        dateOfBirth: "14-05-1998",
      })
    ).toThrow();
  });

  it("rejects empty member update payloads", () => {
    expect(() => updateMemberSchema.parse({})).toThrow(/at least one field/i);
  });

  it("requires a reason when setting manualStatus other than none", () => {
    expect(() =>
      updateMemberStatusSchema.parse({ manualStatus: "suspended" })
    ).toThrow(/reason is required/i);

    const valid = updateMemberStatusSchema.parse({
      manualStatus: "suspended",
      reason: "Policy violation",
    });
    expect(valid.manualStatus).toBe("suspended");

    const cleared = updateMemberStatusSchema.parse({ manualStatus: "none" });
    expect(cleared.manualStatus).toBe("none");
  });

  it("validates member notes", () => {
    const note = createMemberNoteSchema.parse({ body: "Prefers morning workouts" });
    expect(note.isPrivate).toBe(true);

    expect(() => createMemberNoteSchema.parse({ body: "   " })).toThrow();
  });
});
