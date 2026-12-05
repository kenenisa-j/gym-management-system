const EXPECTED_TEST_DB = "gym_management_test";

/**
 * Fail-closed guard for integration tests: verifies DATABASE_URL targets
 * the isolated gym_management_test database without exposing credentials.
 */
export function assertIntegrationTestDatabaseUrl(
  databaseUrl: string | undefined
): void {
  if (!databaseUrl || !databaseUrl.trim()) {
    throw new Error(
      `Integration test safety guard: DATABASE_URL is missing. Configure apps/api/.env.test for "${EXPECTED_TEST_DB}".`
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error(
      `Integration test safety guard: DATABASE_URL is not a valid URL.`
    );
  }

  const dbName = parsed.pathname.replace(/^\/+/, "");
  if (dbName !== EXPECTED_TEST_DB) {
    throw new Error(
      `Integration test safety guard: refusing to run against "${dbName || "(none)"}". Integration tests must target "${EXPECTED_TEST_DB}".`
    );
  }
}
