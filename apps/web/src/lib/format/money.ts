import { en } from "@/messages/en";

const MONEY_PATTERN = /^(-)?(\d+)(?:\.(\d+))?$/;

export interface FormatMoneyOptions {
  currency?: string;
  showCurrency?: boolean;
  fallback?: string;
}

/**
 * Adds 1 to an unsigned integer digit string (e.g. "999" -> "1000") without Number conversion.
 */
function incrementDigitString(digits: string): string {
  const chars = digits.split("");
  for (let i = chars.length - 1; i >= 0; i -= 1) {
    const next = Number(chars[i]) + 1;
    if (next < 10) {
      chars[i] = String(next);
      return chars.join("");
    }
    chars[i] = "0";
  }
  return `1${chars.join("")}`;
}

/**
 * Formats a backend decimal money string (e.g. "1500.00" or "1500") as ETB
 * without converting to IEEE-754 floating-point numbers.
 */
export function formatMoney(
  value: string | null | undefined,
  options: FormatMoneyOptions = {},
): string {
  const {
    currency = en.ui.common.currencyCode,
    showCurrency = true,
    fallback = en.ui.common.emptyValue,
  } = options;

  if (value === null || value === undefined) {
    return fallback;
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return fallback;
  }

  const match = MONEY_PATTERN.exec(trimmed);
  if (!match) {
    return fallback;
  }

  const isNegative = Boolean(match[1]);
  const normalizedWhole = match[2].replace(/^0+(?=\d)/, "");
  const rawFraction = match[3] ?? "";
  const paddedFraction = `${rawFraction}000`;

  let centsDigits = `${normalizedWhole}${paddedFraction.slice(0, 2)}`;
  const thirdDecimalDigit = Number(paddedFraction[2]);
  if (thirdDecimalDigit >= 5) {
    centsDigits = incrementDigitString(centsDigits);
  }

  const paddedCents = centsDigits.padStart(3, "0");
  const wholePart = paddedCents.slice(0, -2);
  const fracPart = paddedCents.slice(-2);
  const groupedWhole = wholePart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const isZero = /^0+$/.test(wholePart) && fracPart === "00";
  const sign = isNegative && !isZero ? "-" : "";
  const formattedNumber = `${sign}${groupedWhole}.${fracPart}`;

  return showCurrency ? `${formattedNumber} ${currency}` : formattedNumber;
}
