import "dotenv/config";

if (!process.env.JWT_ACCESS_SECRET) {
  process.env.JWT_ACCESS_SECRET =
    "test-only-jwt-secret-key-at-least-32-characters-long";
}
