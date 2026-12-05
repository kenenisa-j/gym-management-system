import { NextResponse } from "next/server";
import { AppError, normalizeError } from "@/lib/errors/app-error";

function isDecimalLike(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const ctorName = Object.getPrototypeOf(value)?.constructor?.name;
  return (
    ctorName === "Decimal" ||
    ("d" in value &&
      "e" in value &&
      "s" in value &&
      "toFixed" in value &&
      typeof value.toFixed === "function")
  );
}

export function serializeJson(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (Array.isArray(value)) {
    return value.map((item) => serializeJson(item));
  }

  if (isDecimalLike(value)) {
    return String(value);
  }

  if (typeof value === "object") {
    const result: Record<string, unknown> = {};

    for (const [key, item] of Object.entries(value)) {
      result[key] = serializeJson(item);
    }

    return result;
  }

  return value;
}

export function ok<T>(
  data: T,
  message = "Operation successful",
  status = 200
) {
  return NextResponse.json(
    {
      success: true,
      message,
      data: serializeJson(data),
    },
    { status }
  );
}

export function created<T>(data: T, message = "Created successfully") {
  return ok(data, message, 201);
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function paginated<T>(
  items: T[],
  page: number,
  limit: number,
  total: number,
  message = "Operation successful"
) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return ok(
    {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      } satisfies PaginationMeta,
    },
    message,
    200
  );
}

export function fail(error: AppError) {
  return NextResponse.json(
    {
      success: false,
      message: error.message,
      error: {
        code: error.code,
        details: error.details ?? [],
      },
    },
    { status: error.statusCode }
  );
}

export function withErrorHandling<TArgs extends unknown[]>(
  handler: (...args: TArgs) => Promise<NextResponse>
) {
  return async (...args: TArgs): Promise<NextResponse> => {
    try {
      return await handler(...args);
    } catch (error) {
      return fail(normalizeError(error));
    }
  };
}
