import { describe, it, expect, afterEach } from "vitest";
import { verifyCronAuthorization } from "@/services/notifications.service";

const originalCronSecret = process.env.CRON_SECRET;

afterEach(() => {
  if (originalCronSecret === undefined) {
    delete process.env.CRON_SECRET;
  } else {
    process.env.CRON_SECRET = originalCronSecret;
  }
});

describe("Notifications service cron authentication", () => {
  it("fails closed when CRON_SECRET is unset or empty", () => {
    delete process.env.CRON_SECRET;
    expect(() => verifyCronAuthorization("Bearer anything")).toThrow(
      /not configured/i
    );

    process.env.CRON_SECRET = "   ";
    expect(() => verifyCronAuthorization("Bearer anything")).toThrow(
      /not configured/i
    );
  });

  it("accepts matching Bearer secret and rejects missing/wrong/unequal-length secrets", () => {
    process.env.CRON_SECRET = "super-secret-cron-token-12345";

    expect(() =>
      verifyCronAuthorization("Bearer super-secret-cron-token-12345")
    ).not.toThrow();

    expect(() => verifyCronAuthorization(null)).toThrow(/missing/i);
    expect(() => verifyCronAuthorization("Basic abc")).toThrow(/invalid/i);
    expect(() => verifyCronAuthorization("Bearer short")).toThrow(/invalid/i);
    expect(() =>
      verifyCronAuthorization("Bearer super-secret-cron-token-99999")
    ).toThrow(/invalid/i);
  });
});
