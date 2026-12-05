import { describe, it, expect } from "vitest";
import { assertIntegrationTestDatabaseUrl } from "@/lib/db/test-db-guard";

describe("Integration test database safety guard", () => {
  it("accepts a valid URL targeting gym_management_test", () => {
    expect(() =>
      assertIntegrationTestDatabaseUrl(
        "postgresql://user:pass@localhost:5436/gym_management_test?schema=public"
      )
    ).not.toThrow();
  });

  it("rejects missing, invalid, or non-test database URLs without exposing credentials", () => {
    expect(() => assertIntegrationTestDatabaseUrl(undefined)).toThrow(
      /DATABASE_URL is missing/i
    );
    expect(() => assertIntegrationTestDatabaseUrl("not-a-url")).toThrow(
      /not a valid URL/i
    );
    expect(() =>
      assertIntegrationTestDatabaseUrl(
        "postgresql://user:secretpass@localhost:5436/gym_management?schema=public"
      )
    ).toThrow(/refusing to run against "gym_management"/i);
  });
});
