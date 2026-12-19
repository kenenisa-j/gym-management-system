import { en } from "@/messages/en";

export type StatusTone = "positive" | "warning" | "danger" | "info" | "neutral";

export type KnownStatusKey = keyof typeof en.ui.statuses;

const STATUS_TONE_MAP: Record<KnownStatusKey, StatusTone> = {
  active: "positive",
  verified: "positive",
  allowed: "positive",
  checked_in: "positive",
  pending: "warning",
  frozen: "warning",
  overridden: "warning",
  upcoming: "info",
  not_checked_in: "info",
  expired: "danger",
  voided: "danger",
  disabled: "danger",
  suspended: "danger",
  rejected: "danger",
  cancelled: "neutral",
  inactive: "neutral",
  checked_out: "neutral",
  none: "neutral",
};

const TONE_CLASSES: Record<StatusTone, string> = {
  positive:
    "bg-[var(--gms-status-positive-bg)] text-[var(--gms-status-positive-text)] border-[var(--gms-status-positive)]/25",
  warning:
    "bg-[var(--gms-status-warning-bg)] text-[var(--gms-status-warning-text)] border-[var(--gms-status-warning)]/25",
  danger:
    "bg-[var(--gms-status-danger-bg)] text-[var(--gms-status-danger-text)] border-[var(--gms-status-danger)]/25",
  info: "bg-[var(--gms-status-info-bg)] text-[var(--gms-status-info-text)] border-[var(--gms-status-info)]/25",
  neutral:
    "bg-[var(--gms-status-neutral-bg)] text-[var(--gms-status-neutral-text)] border-[var(--gms-border-strong)]/40",
};

const DOT_CLASSES: Record<StatusTone, string> = {
  positive: "bg-[var(--gms-status-positive)]",
  warning: "bg-[var(--gms-status-warning)]",
  danger: "bg-[var(--gms-status-danger)]",
  info: "bg-[var(--gms-status-info)]",
  neutral: "bg-[var(--gms-status-neutral)]",
};

export interface StatusBadgeProps {
  status: string;
  label?: string;
  tone?: StatusTone;
  className?: string;
}

export function StatusBadge({
  status,
  label,
  tone,
  className = "",
}: StatusBadgeProps) {
  const normalized = status.trim().toLowerCase();
  const knownKey =
    normalized in STATUS_TONE_MAP ? (normalized as KnownStatusKey) : null;

  const resolvedTone: StatusTone =
    tone ?? (knownKey ? STATUS_TONE_MAP[knownKey] : "neutral");

  const resolvedLabel =
    label ??
    (knownKey ? en.ui.statuses[knownKey] : formatFallbackLabel(normalized));

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE_CLASSES[resolvedTone]} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASSES[resolvedTone]}`}
      />
      <span>{resolvedLabel}</span>
    </span>
  );
}

function formatFallbackLabel(raw: string): string {
  if (raw.length === 0) {
    return en.ui.common.emptyValue;
  }
  return raw
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
