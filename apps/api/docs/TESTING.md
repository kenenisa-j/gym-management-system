# Testing & Isolated Test Database Setup

## Safety Policy

- **Never** run integration tests against the development database (`gym_management`).
- All integration tests (`npm run test:integration`) must run exclusively against the isolated `gym_management_test` database.
- Integration tests use [vitest.integration.config.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/vitest.integration.config.ts) and [tests/setup.integration.ts](file:///c:/Users/User/Desktop/gym-management-system/apps/api/tests/setup.integration.ts), which load `.env.test` with `override: true` (never falling back to `.env`).
- Both `tests/setup.integration.ts` and `src/lib/prisma.ts` (when `VITEST_INTEGRATION === "true"`) enforce `assertIntegrationTestDatabaseUrl()`, refusing to run if `DATABASE_URL` does not target `gym_management_test`.

## One-Time Initialization of `gym_management_test`

1. Verify `gym_management_test` does not already exist (or is empty) in Docker container `gms-postgres`:
   ```powershell
   docker exec gms-postgres psql -U gms_user -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'gym_management_test'"
   ```
2. Create `gym_management_test` (if absent):
   ```powershell
   docker exec gms-postgres psql -U gms_user -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE gym_management_test;"
   ```
3. Load the schema, functions, views, triggers, and seed data once into `gym_management_test`:
   ```powershell
   Get-Content .\gym_database_v1.2.sql -Raw | docker exec -i gms-postgres psql -U gms_user -d gym_management_test -v ON_ERROR_STOP=1
   ```
4. Verify seeded roles exist in `gym_management_test`:
   ```powershell
   docker exec gms-postgres psql -U gms_user -d gym_management_test -c "SELECT code FROM roles ORDER BY id;"
   ```

## Running Checks & Tests (`apps/api`)

- **Typecheck & Lint**:
  ```powershell
  npm run typecheck
  npm run lint
  ```
- **Unit Tests** (no database required):
  ```powershell
  npm run test:unit
  ```
- **Integration Tests** (requires `gym_management_test` initialized and `apps/api/.env.test` configured):
  ```powershell
  npm run test:integration
  ```
