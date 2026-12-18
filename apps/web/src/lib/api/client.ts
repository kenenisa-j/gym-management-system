import { getApiBaseUrl } from "./config";
import { ApiClientError, createApiErrorFromEnvelope } from "./errors";
import type { ApiEnvelope, ApiErrorEnvelope } from "./types";

export interface ApiFetchOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  accessToken?: string;
  headers?: HeadersInit;
  signal?: AbortSignal;
  cache?: RequestCache;
}

export interface ApiResult<T> {
  status: number;
  data: T;
  message?: string;
  meta?: Record<string, unknown>;
}

/**
 * Server-side HTTP client for calling the Express/Next API on API_BASE_URL.
 * Normalizes backend JSON envelopes and throws ApiClientError on failure.
 */
export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<ApiResult<T>> {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;
  const headers = new Headers(options.headers);

  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }
  if (options.accessToken) {
    headers.set("Authorization", `Bearer ${options.accessToken}`);
  }

  let bodyInit: BodyInit | undefined;
  if (options.body !== undefined) {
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
      method: options.method ?? "GET",
      headers,
      body: bodyInit,
      cache: options.cache ?? "no-store",
      signal: options.signal,
    });
  } catch {
    throw new ApiClientError({
      status: 503,
      code: "NETWORK_ERROR",
    });
  }

  const parsed = await parseJsonSafely<ApiEnvelope<T>>(response);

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

/**
 * Low-level server-side fetch returning the raw Response object (e.g. for binary downloads/proxy).
 */
export async function apiFetchRaw(
  path: string,
  options: ApiFetchOptions = {},
): Promise<Response> {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;
  const headers = new Headers(options.headers);

  if (options.accessToken) {
    headers.set("Authorization", `Bearer ${options.accessToken}`);
  }

  let bodyInit: BodyInit | undefined;
  if (options.body !== undefined) {
    if (
      typeof options.body === "string" ||
      options.body instanceof FormData ||
      options.body instanceof URLSearchParams ||
      options.body instanceof ArrayBuffer ||
      ArrayBuffer.isView(options.body)
    ) {
      bodyInit = options.body as BodyInit;
    } else {
      if (!headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
      bodyInit = JSON.stringify(options.body);
    }
  }

  try {
    return await fetch(url, {
      method: options.method ?? "GET",
      headers,
      body: bodyInit,
      cache: options.cache ?? "no-store",
      signal: options.signal,
    });
  } catch {
    throw new ApiClientError({
      status: 503,
      code: "NETWORK_ERROR",
    });
  }
}

async function parseJsonSafely<T>(response: Response): Promise<T | null> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return null;
  }
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}
