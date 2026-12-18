const DEFAULT_API_BASE_URL = "http://localhost:4000/api/v1";

/**
 * Returns the backend API base URL for server-side requests.
 * Trims trailing slashes so route paths concatenate cleanly.
 */
export function getApiBaseUrl(): string {
  const configured = process.env.API_BASE_URL?.trim();
  const baseUrl =
    configured && configured.length > 0 ? configured : DEFAULT_API_BASE_URL;
  return baseUrl.replace(/\/+$/, "");
}

/**
 * Determines whether authentication cookies must carry the `Secure` attribute.
 */
export function isSessionCookieSecure(): boolean {
  const raw = process.env.SESSION_COOKIE_SECURE?.trim().toLowerCase();
  if (raw === "true") return true;
  if (raw === "false") return false;
  return process.env.NODE_ENV === "production";
}
