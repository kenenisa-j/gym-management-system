import { NextRequest } from "next/server";
import { z } from "zod";
import { ValidationError } from "@/lib/errors/app-error";

export async function parseJsonBody<T extends z.ZodTypeAny>(
  request: NextRequest,
  schema: T
): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new ValidationError("Invalid or empty JSON request body");
  }
  return schema.parse(raw);
}

export function parseQuery<T extends z.ZodTypeAny>(
  request: NextRequest,
  schema: T
): z.infer<T> {
  const params = Object.fromEntries(request.nextUrl.searchParams.entries());
  return schema.parse(params);
}

const IPV4_OR_IPV6_RE =
  /^(?:(?:\d{1,3}\.){3}\d{1,3}|[0-9a-fA-F:]+)$/;

export interface ClientMetadata {
  ipAddress: string | null;
  userAgent: string | null;
}

export function getClientMetadata(request: NextRequest): ClientMetadata {
  const forwarded = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const candidate = forwarded?.split(",")[0]?.trim() || realIp?.trim() || null;

  const ipAddress =
    candidate && IPV4_OR_IPV6_RE.test(candidate) ? candidate : null;
  const userAgent = request.headers.get("user-agent")?.slice(0, 512) ?? null;

  return { ipAddress, userAgent };
}
