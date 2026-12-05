/**
 * Exact integer-cents (1 ETB = 100 cents) helpers using BigInt
 * to avoid IEEE-754 floating-point rounding errors in financial calculations.
 */
export function toCents(value: string | number | { toString(): string }): bigint {
  const str = typeof value === "string" ? value.trim() : value.toString().trim();
  const match = str.match(/^(-)?(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) {
    throw new Error(`Invalid monetary amount: ${str}`);
  }
  const negative = Boolean(match[1]);
  const whole = BigInt(match[2]!);
  const frac = (match[3] ?? "").padEnd(2, "0");
  const cents = whole * BigInt(100) + BigInt(frac);
  return negative ? -cents : cents;
}

export function fromCents(cents: bigint): string {
  const negative = cents < BigInt(0);
  const abs = negative ? -cents : cents;
  const whole = abs / BigInt(100);
  const frac = (abs % BigInt(100)).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole.toString()}.${frac}`;
}
