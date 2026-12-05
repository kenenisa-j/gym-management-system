import { describe, it, expect, afterEach } from "vitest";
import { formatDateOnly, getGymTodayDate } from "@/lib/utils/date";
import { getQrTokenSecret } from "@/lib/security/tokens";
import { deriveQrToken } from "@/services/attendance.service";
import {
  listAttendanceQuerySchema,
  listCheckinAttemptsQuerySchema,
  manualCheckInSchema,
  qrScanSchema,
  validateQrSchema,
} from "@/validators/attendance";

describe("Attendance validators & Addis Ababa timezone", () => {
  it("computes Africa/Addis_Ababa (UTC+3) local date across midnight boundary", () => {
    // 2026-06-01T21:30:00Z is 2026-06-02T00:30:00+03:00 in Addis Ababa
    const lateUtc = new Date("2026-06-01T21:30:00.000Z");
    expect(formatDateOnly(getGymTodayDate(lateUtc))).toBe("2026-06-02");

    // 2026-06-01T20:59:00Z is 2026-06-01T23:59:00+03:00 in Addis Ababa
    const beforeMidnightAddis = new Date("2026-06-01T20:59:00.000Z");
    expect(formatDateOnly(getGymTodayDate(beforeMidnightAddis))).toBe(
      "2026-06-01"
    );
  });

  it("validates listAttendanceQuerySchema and qrScanSchema", () => {
    const query = listAttendanceQuerySchema.parse({});
    expect(query.page).toBe(1);
    expect(query.limit).toBe(20);
    expect(query.sortOrder).toBe("desc");

    expect(() => qrScanSchema.parse({ qrToken: "short" })).toThrow();
  });

  it("requires overrideReason when override is true", () => {
    expect(() =>
      manualCheckInSchema.parse({ memberId: "1", override: true })
    ).toThrow(/overrideReason/i);

    const valid = manualCheckInSchema.parse({
      memberId: "1",
      override: true,
      overrideReason: "Paying at reception",
    });
    expect(valid.override).toBe(true);
  });

  const originalNodeEnv = process.env.NODE_ENV;
  const originalQrSecret = process.env.QR_TOKEN_SECRET;

  afterEach(() => {
    (process.env as Record<string, string | undefined>).NODE_ENV = originalNodeEnv;
    if (originalQrSecret === undefined) {
      delete process.env.QR_TOKEN_SECRET;
    } else {
      process.env.QR_TOKEN_SECRET = originalQrSecret;
    }
  });

  it("validates validateQrSchema and listCheckinAttemptsQuerySchema", () => {
    expect(() => validateQrSchema.parse({ token: "short" })).toThrow();
    const validQr = validateQrSchema.parse({ token: "abcdefghij123456" });
    expect(validQr.token).toBe("abcdefghij123456");

    const parsed = listCheckinAttemptsQuerySchema.parse({
      page: "2",
      page_size: "15",
      result: "invalid_qr",
      from: "2026-12-01",
      to: "2026-12-04",
      member_id: "42",
    });
    expect(parsed.page).toBe(2);
    expect(parsed.limit).toBe(15);
    expect(parsed.result).toBe("invalid_qr");
    expect(parsed.from).toBe("2026-12-01");
    expect(parsed.to).toBe("2026-12-04");
    expect(parsed.memberId).toBe("42");

    expect(() =>
      listCheckinAttemptsQuerySchema.parse({ result: "bogus" })
    ).toThrow();
    expect(() =>
      listCheckinAttemptsQuerySchema.parse({ from: "12/01/2026" })
    ).toThrow();
  });

  it("derives deterministic QR tokens and requires QR_TOKEN_SECRET in production", () => {
    process.env.QR_TOKEN_SECRET = "test-qr-secret-at-least-32-characters-long";
    const createdAt = new Date("2026-12-04T08:00:00.000Z");

    const t1 = deriveQrToken(BigInt("10"), createdAt);
    const t2 = deriveQrToken(BigInt("10"), createdAt);
    const t3 = deriveQrToken(BigInt("11"), createdAt);
    expect(t1).toBe(t2);
    expect(t1).not.toBe(t3);

    delete process.env.QR_TOKEN_SECRET;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    expect(() => getQrTokenSecret()).toThrow(/QR_TOKEN_SECRET/);
  });
});
