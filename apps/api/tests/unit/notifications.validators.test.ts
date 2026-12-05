import { describe, it, expect } from "vitest";
import {
  listNotificationsQuerySchema,
  pushTokenSchema,
} from "@/validators/notifications";

describe("Notifications validators", () => {
  it("parses default and explicit pagination and unread_only boolean query strings", () => {
    const defaults = listNotificationsQuerySchema.parse({});
    expect(defaults.page).toBe(1);
    expect(defaults.page_size).toBe(25);
    expect(defaults.unread_only).toBeUndefined();

    const parsedTrue = listNotificationsQuerySchema.parse({
      page: "2",
      page_size: "10",
      unread_only: "true",
    });
    expect(parsedTrue).toEqual({
      page: 2,
      page_size: 10,
      unread_only: true,
    });

    const parsedFalse = listNotificationsQuerySchema.parse({
      unread_only: "false",
    });
    expect(parsedFalse.unread_only).toBe(false);
  });

  it("rejects invalid pagination and invalid unread_only boolean values", () => {
    expect(() => listNotificationsQuerySchema.parse({ page: "0" })).toThrow();
    expect(() =>
      listNotificationsQuerySchema.parse({ page_size: "101" })
    ).toThrow();
    expect(() =>
      listNotificationsQuerySchema.parse({ unread_only: "yes" })
    ).toThrow();
    expect(() =>
      listNotificationsQuerySchema.parse({ unread_only: "1" })
    ).toThrow();
  });

  it("validates Android and iOS push tokens and rejects empty, oversized, or invalid platforms", () => {
    const android = pushTokenSchema.parse({
      token: "  fcm-token-abc-123:XYZ  ",
      platform: "android",
    });
    expect(android).toEqual({
      token: "fcm-token-abc-123:XYZ",
      platform: "android",
    });

    const ios = pushTokenSchema.parse({
      token: "apns-device-token-987654",
      platform: "ios",
    });
    expect(ios.platform).toBe("ios");

    expect(() =>
      pushTokenSchema.parse({ token: "   ", platform: "android" })
    ).toThrow(/required/i);
    expect(() =>
      pushTokenSchema.parse({ token: "a".repeat(513), platform: "ios" })
    ).toThrow(/512/);
    expect(() =>
      pushTokenSchema.parse({ token: "valid-token", platform: "web" })
    ).toThrow();
  });
});
