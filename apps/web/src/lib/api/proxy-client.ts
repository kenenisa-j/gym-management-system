import { ApiClientError, createApiErrorFromEnvelope } from "@/lib/api/errors";
import type { ApiEnvelope, ApiErrorEnvelope } from "@/lib/api/types";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type QueryParamValue = string | number | boolean | null | undefined;
export type QueryParams = Record<string, QueryParamValue>;

export interface ProxyFetchOptions {
  path: string;
  method?: HttpMethod;
  query?: QueryParams;
  body?: unknown;
  headers?: HeadersInit;
  signal?: AbortSignal;
  idempotency?: boolean | string;
}

export interface ProxyFetchResult<T> {
  status: number;
  data: T;
  message?: string;
  meta?: Record<string, unknown>;
}

const FINANCIAL_MUTATION_PREFIXES = [
  "payments",
  "refunds",
  "expenses",
] as const;

/**
 * Strips leading slashes and returns the normalized endpoint path (without `/api/v1`).
 */
export function normalizeProxyPath(rawPath: string): string {
  return rawPath
    .trim()
    .replace(/^\/+/, "")
    .replace(/^api\/v1\//, "");
}

/**
 * Builds a `/api/proxy/[...path]` URL from path + query params.
 * Never references the backend origin directly.
 */
export function buildProxyUrl(rawPath: string, query?: QueryParams): string {
  const normalized = normalizeProxyPath(rawPath);
  const baseUrl = `/api/proxy/${normalized}`;

  if (!query) {
    return baseUrl;
  }

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  }

  const qs = params.toString();
  return qs.length > 0 ? `${baseUrl}?${qs}` : baseUrl;
}

/**
 * Determines whether a request targets member creation or financial mutations
 * where an `Idempotency-Key` header should be attached.
 */
export function shouldAttachIdempotencyKey(
  method: HttpMethod,
  rawPath: string,
): boolean {
  if (method === "GET") {
    return false;
  }

  const path = normalizeProxyPath(rawPath).split("?")[0];
  if (method === "POST" && path === "members") {
    return true;
  }

  return FINANCIAL_MUTATION_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

/**
 * Generates a UUID v4 idempotency key for mutating requests.
 */
export function generateIdempotencyKey(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }
  const randomPart = Math.random().toString(36).slice(2, 12);
  return `gms-${Date.now().toString(36)}-${randomPart}`;
}

/**
 * Browser-safe proxy client forwarding requests through `/api/proxy/[...path]`.
 * Never attaches or exposes backend JWTs; throws ApiClientError on failure.
 */
export async function proxyFetch<T>(
  options: ProxyFetchOptions,
): Promise<ProxyFetchResult<T>> {
  const method: HttpMethod = options.method ?? "GET";
  const url = buildProxyUrl(options.path, options.query);
  const headers = new Headers(options.headers);

  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }

  if (typeof options.idempotency === "string") {
    if (options.idempotency.trim().length > 0) {
      headers.set("Idempotency-Key", options.idempotency.trim());
    }
  } else if (
    options.idempotency !== false &&
    (options.idempotency === true ||
      shouldAttachIdempotencyKey(method, options.path))
  ) {
    if (!headers.has("Idempotency-Key")) {
      headers.set("Idempotency-Key", generateIdempotencyKey());
    }
  }

  let bodyInit: BodyInit | undefined;
  if (options.body !== undefined && method !== "GET") {
    if (
      typeof options.body === "string" ||
      options.body instanceof FormData ||
      options.body instanceof URLSearchParams
    ) {
      bodyInit = options.body;
    } else {
      if (!headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
      bodyInit = JSON.stringify(options.body);
    }
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: bodyInit,
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new ApiClientError({
      status: 503,
      code: "NETWORK_ERROR",
    });
  }

  const contentType = response.headers.get("content-type") ?? "";
  let parsed: ApiEnvelope<T> | null = null;
  if (contentType.includes("application/json")) {
    parsed = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;
  }

  if (!response.ok || (parsed && parsed.success === false)) {
    throw createApiErrorFromEnvelope(
      response.status,
      parsed && parsed.success === false
        ? (parsed as Partial<ApiErrorEnvelope>)
        : null,
    );
  }

  if (!parsed || typeof parsed !== "object" || !("data" in parsed)) {
    return {
      status: response.status,
      data: parsed as T,
    };
  }

  return {
    status: response.status,
    data: parsed.data,
    message: parsed.message,
    meta: parsed.meta,
  };
}
