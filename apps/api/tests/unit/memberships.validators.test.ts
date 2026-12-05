import { describe, it, expect } from "vitest";
import { addDaysToDate, formatDateOnly, parseDateOnly } from "@/lib/utils/date";
import {
  assignMembershipSchema,
  cancelMembershipSchema,
  extendMembershipSchema,
  freezeMembershipSchema,
} from "@/validators/memberships";

describe("Memberships validators & date helpers", () => {
  it("adds days to UTC date-only values without DST drift", () => {
    const start = parseDateOnly("2026-01-01");
    const end = addDaysToDate(start, 29);
    expect(formatDateOnly(end)).toBe("2026-01-30");
  });

  it("validates assignMembershipSchema date ordering", () => {
    const valid = assignMembershipSchema.parse({
      memberId: "1",
      planId: "2",
      startDate: "2026-02-01",
      endDate: "2026-03-02",
    });
    expect(valid.memberId).toBe("1");

    expect(() =>
      assignMembershipSchema.parse({
        memberId: "1",
        planId: "2",
        startDate: "2026-02-10",
        endDate: "2026-02-01",
      })
    ).toThrow(/endDate/i);
  });

  it("validates extend, cancel, and freeze schemas", () => {
    expect(() =>
      extendMembershipSchema.parse({ extraDays: 0, reason: "Bonus" })
    ).toThrow();

    expect(() => cancelMembershipSchema.parse({ reason: " " })).toThrow();

    expect(() =>
      freezeMembershipSchema.parse({
        freezeStart: "2026-03-10",
        freezeEnd: "2026-03-01",
        reason: "Travel",
      })
    ).toThrow(/freezeEnd/i);
  });
});
