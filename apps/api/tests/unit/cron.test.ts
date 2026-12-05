import { describe, it, expect, afterEach } from "vitest";
import { verifyCronAuthorization } from "@/services/notifications.service";
import {
  CLEANUP_RETENTION_DAYS,
  getCleanupCutoffDate,
} from "@/services/cron.service";

describe("Module 22: Cron authentication & cleanup retention helpers", () => {
  const originalCronSecret = process.env.CRON_SECRET;

  afterEach(() => {
    if (originalCronSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalCronSecret;
    }
  });

  it("rejects missing CRON_SECRET, missing header, wrong scheme, and wrong token without leaking secret", () => {
    delete process.env.CRON_SECRET;
    expect(() => verifyCronAuthorization("Bearer anything")).toThrow(
      /not configured/i
    );

    const secret = "super-secret-cron-token-value-123456";
    process.env.CRON_SECRET = secret;

    expect(() => verifyCronAuthorization(null)).toThrow(/Missing Authorization/i);
    expect(() => verifyCronAuthorization("Basic abc")).toThrow(/Invalid Authorization/i);

    let errMsg = "";
    try {
      verifyCronAuthorization("Bearer wrong-secret-token");
    } catch (err) {
      errMsg = (err as Error).message;
    }
    expect(errMsg).toMatch(/Invalid cron credentials/i);
    expect(errMsg).not.toContain(secret);

    expect(() => verifyCronAuthorization(`Bearer ${secret}`)).not.toThrow();
  });

  it("computes the exact 30-day cleanup retention cutoff", () => {
    expect(CLEANUP_RETENTION_DAYS).toBe(30);
    const now = new Date("2026-12-31T12:00:00.000Z");
    const cutoff = getCleanupCutoffDate(now);
    expect(cutoff.toISOString()).toBe("2026-12-01T12:00:00.000Z");
  });
});
