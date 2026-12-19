import type { ReactNode } from "react";
import { en } from "@/messages/en";
import { InboxIcon } from "./UiIcons";

export interface EmptyStateProps {
  title?: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  title = en.ui.emptyState.defaultTitle,
  description = en.ui.emptyState.defaultDescription,
  icon,
  action,
  compact = false,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--gms-border-strong)] bg-[var(--gms-bg-surface)] text-center ${
        compact ? "px-4 py-8" : "px-6 py-12"
      } ${className}`}
    >
      <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--gms-bg-surface-muted)] text-[var(--gms-text-secondary)]">
        {icon ?? <InboxIcon className="h-5 w-5" />}
      </div>
      <h2 className="mt-3 text-base font-semibold text-[var(--gms-text-primary)]">
        {title}
      </h2>
      {description ? (
        <p className="mt-1 max-w-md text-sm text-[var(--gms-text-secondary)]">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
