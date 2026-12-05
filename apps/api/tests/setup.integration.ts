import path from "node:path";
import dotenv from "dotenv";
import { assertIntegrationTestDatabaseUrl } from "../src/lib/db/test-db-guard";

process.env.VITEST_INTEGRATION = "true";
(process.env as Record<string, string | undefined>).NODE_ENV = "test";

// Load .env.test explicitly with override so .env (gym_management) is never used as fallback.
const envTestPath = path.resolve(process.cwd(), ".env.test");
const loaded = dotenv.config({ path: envTestPath, override: true });

if (loaded.error && !process.env.DATABASE_URL) {
  throw new Error(
    "Missing apps/api/.env.test and no DATABASE_URL provided. Refusing to fall back to .env."
  );
}

assertIntegrationTestDatabaseUrl(process.env.DATABASE_URL);

if (!process.env.JWT_ACCESS_SECRET) {
  process.env.JWT_ACCESS_SECRET =
    "test-only-jwt-secret-key-at-least-32-characters-long";
}

if (!process.env.QR_TOKEN_SECRET) {
  process.env.QR_TOKEN_SECRET =
    "test-only-qr-secret-key-at-least-32-characters-long";
}
