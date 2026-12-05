import { describe, it, expect, beforeEach } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/security/password";
import {
  generateAuthCode,
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
  verifyAccessToken,
  verifyAuthCodeHash,
} from "@/lib/security/tokens";
import { checkRateLimit, clearRateLimitStore } from "@/lib/security/rate-limit";
import {
  getAllowedCorsOrigins,
  getSecurityHeaders,
} from "@/lib/security/headers";
import { proxy } from "@/proxy";
import { NextRequest } from "next/server";
import { normalizePhone, registerSchema } from "@/validators/auth";

describe("Security utilities", () => {
  beforeEach(() => {
    clearRateLimitStore();
  });

  it("hashes and verifies passwords with scrypt", async () => {
    const hash = await hashPassword("StrongPass#2026");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("StrongPass#2026", hash)).toBe(true);
    expect(await verifyPassword("WrongPassword", hash)).toBe(false);
  });

  it("signs, verifies, and rejects tampered or expired access tokens", () => {
    const { token } = signAccessToken("42", "owner", {
      sessionId: "99",
      ttlSeconds: 60,
    });
    const payload = verifyAccessToken(token);
    expect(payload.sub).toBe("42");
    expect(payload.role).toBe("owner");
    expect(payload.sid).toBe("99");

    const parts = token.split(".");
    const tampered = `${parts[0]}.${parts[1]}.invalid_sig`;
    expect(() => verifyAccessToken(tampered)).toThrow();

    const expired = signAccessToken("42", "owner", -10);
    expect(() => verifyAccessToken(expired.token)).toThrow();
  });

  it("generates and hashes refresh tokens and 6-digit auth codes", () => {
    const rt = generateRefreshToken();
    expect(rt.raw.length).toBeGreaterThan(32);
    expect(hashRefreshToken(rt.raw)).toBe(rt.hash);

    const otp = generateAuthCode();
    expect(otp.code).toMatch(/^\d{6}$/);
    expect(verifyAuthCodeHash(otp.code, otp.hash)).toBe(true);
    expect(verifyAuthCodeHash("000000", otp.hash)).toBe(false);
  });

  it("enforces sliding-window rate limits", () => {
    checkRateLimit({ key: "test-ip", limit: 2, windowMs: 60_000 });
    checkRateLimit({ key: "test-ip", limit: 2, windowMs: 60_000 });
    expect(() =>
      checkRateLimit({ key: "test-ip", limit: 2, windowMs: 60_000 })
    ).toThrow(/Too many requests/i);
  });

  it("normalizes Ethiopian phone numbers and strips unknown registration fields", () => {
    expect(normalizePhone("0911223344")).toBe("+251911223344");
    expect(normalizePhone("+251 911 223 344")).toBe("+251911223344");

    const parsed = registerSchema.parse({
      fullName: "Abebe Bikila",
      phone: "0911223344",
      email: "ABEBE@EXAMPLE.COM",
      password: "Password123!",
      role: "owner", // must be ignored/stripped
    });
    expect(parsed.phone).toBe("+251911223344");
    expect(parsed.email).toBe("abebe@example.com");
    expect("role" in parsed).toBe(false);
  });

  it("applies security headers and enforces CORS_ALLOWED_ORIGINS allowlist in proxy", () => {
    const devHeaders = getSecurityHeaders(false, false);
    expect(devHeaders.find((h) => h.key === "X-Content-Type-Options")?.value).toBe(
      "nosniff"
    );
    expect(devHeaders.find((h) => h.key === "X-Frame-Options")?.value).toBe(
      "DENY"
    );
    expect(
      devHeaders.find((h) => h.key === "Strict-Transport-Security")
    ).toBeUndefined();

    const prodHeaders = getSecurityHeaders(true, true);
    expect(
      prodHeaders.find((h) => h.key === "Strict-Transport-Security")?.value
    ).toContain("max-age=31536000");

    const origCors = process.env.CORS_ALLOWED_ORIGINS;
    const origNodeEnv = process.env.NODE_ENV;
    process.env.CORS_ALLOWED_ORIGINS = "https://admin.gym.test, *";
    try {
      const allowedSet = getAllowedCorsOrigins();
      expect(allowedSet.has("https://admin.gym.test")).toBe(true);
      expect(allowedSet.has("*")).toBe(false);

      // Request without Origin (mobile/same-origin) passes with security headers and no wildcard CORS
      const mobileRes = proxy(
        new NextRequest("http://localhost:3000/api/v1/health")
      );
      expect(mobileRes.status).toBe(200);
      expect(mobileRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(mobileRes.headers.get("X-Frame-Options")).toBe("DENY");
      expect(mobileRes.headers.get("Referrer-Policy")).toBe(
        "strict-origin-when-cross-origin"
      );
      expect(mobileRes.headers.get("Access-Control-Allow-Origin")).toBeNull();
      expect(mobileRes.headers.get("Strict-Transport-Security")).toBeNull();

      // Unapproved, deceptive suffix, and malformed origins are rejected with 403 and retain security headers
      for (const rejectedOrigin of [
        "https://evil.example.com",
        "https://admin.gym.test.evil.com",
        "not-a-valid-origin",
      ]) {
        const badRes = proxy(
          new NextRequest("http://localhost:3000/api/v1/health", {
            headers: { origin: rejectedOrigin },
          })
        );
        expect(badRes.status).toBe(403);
        expect(badRes.headers.get("Access-Control-Allow-Origin")).toBeNull();
        expect(badRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
        expect(badRes.headers.get("X-Frame-Options")).toBe("DENY");
      }

      // Approved cross-origin GET succeeds with exact origin, Vary: Origin, and credentials
      const allowedGet = proxy(
        new NextRequest("http://localhost:3000/api/v1/health", {
          headers: { origin: "https://admin.gym.test" },
        })
      );
      expect(allowedGet.status).toBe(200);
      expect(allowedGet.headers.get("Access-Control-Allow-Origin")).toBe(
        "https://admin.gym.test"
      );
      expect(allowedGet.headers.get("Vary")).toBe("Origin");
      expect(allowedGet.headers.get("Access-Control-Allow-Credentials")).toBe(
        "true"
      );

      // Approved cross-origin OPTIONS preflight succeeds with 204 and required headers
      const preflightRes = proxy(
        new NextRequest("http://localhost:3000/api/v1/health", {
          method: "OPTIONS",
          headers: { origin: "https://admin.gym.test" },
        })
      );
      expect(preflightRes.status).toBe(204);
      expect(preflightRes.headers.get("Access-Control-Allow-Origin")).toBe(
        "https://admin.gym.test"
      );
      expect(preflightRes.headers.get("Vary")).toBe("Origin");
      expect(preflightRes.headers.get("Access-Control-Allow-Credentials")).toBe(
        "true"
      );
      const allowedHeaders =
        preflightRes.headers.get("Access-Control-Allow-Headers") ?? "";
      expect(allowedHeaders).toContain("Authorization");
      expect(allowedHeaders).toContain("Content-Type");

      // Production HTTPS emits Strict-Transport-Security via proxy
      (process.env as Record<string, string | undefined>).NODE_ENV =
        "production";
      const prodHttpsRes = proxy(
        new NextRequest("https://api.gym.test/api/v1/health")
      );
      expect(prodHttpsRes.headers.get("Strict-Transport-Security")).toContain(
        "max-age=31536000"
      );
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV =
        origNodeEnv;
      if (origCors === undefined) {
        delete process.env.CORS_ALLOWED_ORIGINS;
      } else {
        process.env.CORS_ALLOWED_ORIGINS = origCors;
      }
    }
  });
});
