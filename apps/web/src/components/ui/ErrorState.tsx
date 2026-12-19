"use client";

import type { ReactNode } from "react";
import { en } from "@/messages/en";
import { AlertTriangleIcon } from "./UiIcons";

export interface ErrorStateProps {
  title?: string;
  message?: string;
  retryLabel?: string;
  onRetry?: () => void;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function ErrorState({
  title = en.ui.errorState.defaultTitle,
  message = en.ui.errorState.defaultDescription,
  retryLabel = en.ui.common.retry,
  onRetry,
  action,
  compact = false,
  className = "",
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={`flex flex-col items-center justify-center rounded-2xl border border-[var(--gms-status-danger)]/30 bg-[var(--gms-status-danger-bg)] text-center ${
        compact ? "px-4 py-7" : "px-6 py-10"
      } ${className}`}
    >
      <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--gms-bg-surface)] text-[var(--gms-status-danger)] shadow-xs">
        <AlertTriangleIcon className="h-5 w-5" />
      </div>
      <h2 className="mt-3 text-base font-semibold text-[var(--gms-text-primary)]">
        {title}
      </h2>
      {message ? (
        <p className="mt-1 max-w-md text-sm text-[var(--gms-text-secondary)]">
          {message}
        </p>
      ) : null}

      {onRetry || action ? (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[var(--gms-border-strong)] bg-[var(--gms-bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--gms-text-primary)] transition hover:bg-[var(--gms-bg-surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gms-brand-primary)]"
            >
              {retryLabel}
            </button>
          ) : null}
          {action}
        </div>
      ) : null}
    </div>
  );
}
