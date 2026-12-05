import crypto from "node:crypto";
import { UnauthorizedError } from "@/lib/errors/app-error";

export interface AccessTokenPayload {
  sub: string;
  role: string;
  sid?: string;
  jti: string;
  iat: number;
  exp: number;
}

const DEFAULT_ACCESS_TTL_SECONDS = 15 * 60; // 15 minutes
export const DEFAULT_REFRESH_TTL_DAYS = 30;
export const DEFAULT_AUTH_CODE_TTL_MINUTES = 15;

function getAccessSecret(): string {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (secret && secret.length >= 32) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "JWT_ACCESS_SECRET must be set to a strong secret (>= 32 chars) in production"
    );
  }
  return (
    secret || "dev-only-insecure-jwt-secret-change-in-production-32chars"
  );
}

function getAuthCodeSecret(): string {
  return process.env.AUTH_CODE_SECRET || getAccessSecret();
}

export function getQrTokenSecret(): string {
  const secret = process.env.QR_TOKEN_SECRET?.trim();
  if (secret && secret.length >= 32) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "QR_TOKEN_SECRET must be set to a strong secret (>= 32 chars) in production"
    );
  }
  if (secret && secret.length > 0) {
    return secret;
  }
  return getAuthCodeSecret();
}

export function getFileSigningSecret(): string {
  const secret = process.env.FILE_SIGNING_SECRET?.trim();
  if (secret && secret.length >= 32) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "FILE_SIGNING_SECRET must be set to a strong secret (>= 32 chars) in production"
    );
  }
  if (secret && secret.length > 0) {
    return secret;
  }
  return getAuthCodeSecret();
}

export function signFileDownloadToken(
  fileId: string,
  expiresAtEpochSec: number
): string {
  return crypto
    .createHmac("sha256", getFileSigningSecret())
    .update(`file-download:v1:${fileId}:${expiresAtEpochSec}`)
    .digest("base64url");
}

export function verifyFileDownloadToken(
  fileId: string,
  expiresAtEpochSec: number,
  providedSig: string
): boolean {
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(expiresAtEpochSec) || expiresAtEpochSec <= nowSec) {
    return false;
  }
  const expected = Buffer.from(
    signFileDownloadToken(fileId, expiresAtEpochSec),
    "utf8"
  );
  const provided = Buffer.from(providedSig, "utf8");
  if (expected.length !== provided.length) {
    return false;
  }
  return crypto.timingSafeEqual(expected, provided);
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

export function getAccessTokenTtlSeconds(): number {
  const raw = Number(process.env.JWT_ACCESS_TTL_SECONDS);
  if (Number.isFinite(raw) && raw >= 60 && raw <= 86400) {
    return Math.floor(raw);
  }
  return DEFAULT_ACCESS_TTL_SECONDS;
}

export function signAccessToken(
  userId: string,
  roleCode: string,
  optionsOrTtl?: number | { sessionId?: string; ttlSeconds?: number }
): { token: string; expiresIn: number; payload: AccessTokenPayload } {
  const ttlSeconds =
    typeof optionsOrTtl === "number"
      ? optionsOrTtl
      : optionsOrTtl?.ttlSeconds ?? getAccessTokenTtlSeconds();
  const sessionId =
    typeof optionsOrTtl === "object" ? optionsOrTtl.sessionId : undefined;

  const now = Math.floor(Date.now() / 1000);
  const payload: AccessTokenPayload = {
    sub: userId,
    role: roleCode,
    ...(sessionId ? { sid: sessionId } : {}),
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + ttlSeconds,
  };

  const headerEncoded = base64UrlEncode(
    JSON.stringify({ alg: "HS256", typ: "JWT" })
  );
  const payloadEncoded = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${headerEncoded}.${payloadEncoded}`;

  const signature = crypto
    .createHmac("sha256", getAccessSecret())
    .update(signingInput)
    .digest("base64url");

  return {
    token: `${signingInput}.${signature}`,
    expiresIn: ttlSeconds,
    payload,
  };
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new UnauthorizedError("Invalid access token", "INVALID_TOKEN");
  }

  const [headerEncoded, payloadEncoded, signatureProvided] = parts;
  if (!headerEncoded || !payloadEncoded || !signatureProvided) {
    throw new UnauthorizedError("Invalid access token", "INVALID_TOKEN");
  }

  let header: { alg?: string; typ?: string };
  try {
    header = JSON.parse(base64UrlDecode(headerEncoded));
  } catch {
    throw new UnauthorizedError("Invalid access token", "INVALID_TOKEN");
  }

  if (header.alg !== "HS256" || header.typ !== "JWT") {
    throw new UnauthorizedError("Invalid access token", "INVALID_TOKEN");
  }

  const signingInput = `${headerEncoded}.${payloadEncoded}`;
  const expectedSig = crypto
    .createHmac("sha256", getAccessSecret())
    .update(signingInput)
    .digest();

  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(signatureProvided, "base64url");
  } catch {
    throw new UnauthorizedError("Invalid access token", "INVALID_TOKEN");
  }

  if (
    providedSig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(providedSig, expectedSig)
  ) {
    throw new UnauthorizedError("Invalid access token", "INVALID_TOKEN");
  }

  let payload: AccessTokenPayload;
  try {
    payload = JSON.parse(base64UrlDecode(payloadEncoded));
  } catch {
    throw new UnauthorizedError("Invalid access token", "INVALID_TOKEN");
  }

  if (
    !payload ||
    typeof payload.sub !== "string" ||
    payload.sub.length === 0 ||
    typeof payload.role !== "string" ||
    payload.role.length === 0 ||
    typeof payload.exp !== "number" ||
    (payload.sid !== undefined &&
      (typeof payload.sid !== "string" || payload.sid.length === 0))
  ) {
    throw new UnauthorizedError("Invalid access token", "INVALID_TOKEN");
  }

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp <= now) {
    throw new UnauthorizedError("Access token has expired", "TOKEN_EXPIRED");
  }

  return payload;
}

export function hashRefreshToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateRefreshToken(): { raw: string; hash: string } {
  const raw = crypto.randomBytes(48).toString("base64url");
  const hash = hashRefreshToken(raw);
  return { raw, hash };
}

export function hashAuthCode(code: string): string {
  return crypto
    .createHmac("sha256", getAuthCodeSecret())
    .update(code)
    .digest("hex");
}

export function generateAuthCode(): { code: string; hash: string } {
  const code = String(crypto.randomInt(100000, 1000000));
  const hash = hashAuthCode(code);
  return { code, hash };
}

export function verifyAuthCodeHash(code: string, expectedHash: string): boolean {
  const computed = Buffer.from(hashAuthCode(code), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  if (computed.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(computed, expected);
}
