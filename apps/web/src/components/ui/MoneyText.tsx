import { formatMoney } from "@/lib/format/money";

export interface MoneyTextProps {
  amount: string | null | undefined;
  currency?: string;
  showCurrency?: boolean;
  fallback?: string;
  className?: string;
}

export function MoneyText({
  amount,
  currency,
  showCurrency = true,
  fallback,
  className = "",
}: MoneyTextProps) {
  const formatted = formatMoney(amount, { currency, showCurrency, fallback });
  return <span className={`tabular-nums ${className}`}>{formatted}</span>;
}
