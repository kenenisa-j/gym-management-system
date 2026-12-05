import { TooManyRequestsError } from "@/lib/errors/app-error";

interface RateLimitEntry {
  timestamps: number[];
}

const store = new Map<string, RateLimitEntry>();
const MAX_STORE_SIZE = 10_000;

export interface RateLimitOptions {
  key: string;
  limit: number;
  windowMs: number;
}

export function checkRateLimit({
  key,
  limit,
  windowMs,
}: RateLimitOptions): { remaining: number; resetAt: number } {
  const now = Date.now();
  const windowStart = now - windowMs;

  if (store.size > MAX_STORE_SIZE) {
    for (const [entryKey, entry] of store.entries()) {
      const recent = entry.timestamps.filter((t) => t > windowStart);
      if (recent.length === 0) {
        store.delete(entryKey);
      } else {
        entry.timestamps = recent;
      }
    }
  }

  const existing = store.get(key);
  const recent = existing
    ? existing.timestamps.filter((t) => t > windowStart)
    : [];

  if (recent.length >= limit) {
    const oldest = recent[0] ?? now;
    const resetAt = oldest + windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
    throw new TooManyRequestsError(
      `Too many requests. Please try again in ${retryAfterSeconds} seconds.`,
      { retryAfterSeconds }
    );
  }

  recent.push(now);
  store.set(key, { timestamps: recent });

  return {
    remaining: Math.max(0, limit - recent.length),
    resetAt: (recent[0] ?? now) + windowMs,
  };
}

export function clearRateLimitStore(): void {
  store.clear();
}
