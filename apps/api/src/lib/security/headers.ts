export function getSecurityHeaders(
  isProduction = process.env.NODE_ENV === "production",
  isHttps = true
): Array<{ key: string; value: string }> {
  const headers: Array<{ key: string; value: string }> = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
  ];

  if (isProduction && isHttps) {
    headers.push({
      key: "Strict-Transport-Security",
      value: "max-age=31536000; includeSubDomains",
    });
  }

  return headers;
}

export function getAllowedCorsOrigins(): Set<string> {
  const raw = process.env.CORS_ALLOWED_ORIGINS?.trim();
  if (!raw) return new Set();

  const origins = new Set<string>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim().replace(/\/+$/, "");
    if (!trimmed || trimmed === "*") {
      continue;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origin entries
    }
  }
  return origins;
}

export function isOriginAllowed(
  origin: string,
  requestOrigin: string,
  allowlist = getAllowedCorsOrigins()
): boolean {
  if (origin === requestOrigin) {
    return true;
  }
  return allowlist.has(origin);
}
