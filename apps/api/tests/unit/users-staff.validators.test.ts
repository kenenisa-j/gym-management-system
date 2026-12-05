import { describe, it, expect } from "vitest";
import { serializeJson } from "@/lib/http/response";
import {
  createStaffSchema,
  listUsersQuerySchema,
  parseBigIntId,
  parseSmallIntId,
  updateUserSchema,
} from "@/validators/users-staff";

describe("Users and Staff validators & serialization", () => {
  it("parses and validates user list query defaults", () => {
    const query = listUsersQuerySchema.parse({});
    expect(query.page).toBe(1);
    expect(query.limit).toBe(20);
    expect(query.sortBy).toBe("createdAt");
    expect(query.sortOrder).toBe("desc");
  });

  it("normalizes staff phone and validates roleCode", () => {
    const parsed = createStaffSchema.parse({
      fullName: "Dawit Tesfaye",
      phone: "0911556677",
      email: "DAWIT@GYM.ET",
      roleCode: "trainer",
      jobTitle: "Senior Strength Coach",
      trainerProfile: {
        specialization: "Hypertrophy",
      },
    });
    expect(parsed.phone).toBe("+251911556677");
    expect(parsed.email).toBe("dawit@gym.et");
    expect(parsed.roleCode).toBe("trainer");

    expect(() =>
      createStaffSchema.parse({
        fullName: "Invalid Role",
        phone: "+251911556678",
        roleCode: "member",
      })
    ).toThrow();
  });

  it("rejects empty update payloads", () => {
    expect(() => updateUserSchema.parse({})).toThrow(/at least one field/i);
  });

  it("validates BigInt and SmallInt route IDs", () => {
    expect(parseBigIntId("123")).toBe(BigInt(123));
    expect(() => parseBigIntId("0")).toThrow();
    expect(() => parseBigIntId("abc")).toThrow();

    expect(parseSmallIntId("5")).toBe(5);
    expect(() => parseSmallIntId("40000")).toThrow();
  });

  it("serializes BigInt, Date, and Decimal-like values cleanly", () => {
    const decimalLike = {
      d: [1500],
      e: 3,
      s: 1,
      toFixed: () => "1500.00",
      toString: () => "1500.00",
    };
    const serialized = serializeJson({
      id: BigInt(99),
      amount: decimalLike,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    }) as Record<string, unknown>;

    expect(serialized.id).toBe("99");
    expect(serialized.amount).toBe("1500.00");
    expect(serialized.createdAt).toBe("2026-01-01T00:00:00.000Z");
  });
});
