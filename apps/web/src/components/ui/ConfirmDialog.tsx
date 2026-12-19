"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { CloseIcon, SpinnerIcon } from "@/components/shell/ShellIcons";
import { en } from "@/messages/en";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "default" | "destructive";
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  initialReason?: string;
  isLoading?: boolean;
  onConfirm: (reason?: string) => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = en.ui.common.confirm,
  cancelLabel = en.ui.common.cancel,
  variant = "default",
  requireReason = false,
  reasonLabel = en.ui.confirmDialog.reasonLabel,
  reasonPlaceholder = en.ui.confirmDialog.reasonPlaceholder,
  initialReason = "",
  isLoading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const reasonInputId = useId();
  const reasonErrorId = useId();

  const [reason, setReason] = useState(initialReason);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setReason(initialReason);
      setReasonError(null);
    }
  }

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isLoading) {
        onCancel();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, isLoading, onCancel]);

  if (!open) {
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isLoading) {
      return;
    }

    const trimmedReason = reason.trim();
    if (requireReason && trimmedReason.length === 0) {
      setReasonError(en.ui.confirmDialog.reasonRequired);
      return;
    }

    setReasonError(null);
    await onConfirm(requireReason ? trimmedReason : undefined);
  }

  const confirmClasses =
    variant === "destructive"
      ? "bg-[var(--gms-status-danger)] hover:opacity-90 focus-visible:outline-[var(--gms-status-danger)]"
      : "bg-[var(--gms-brand-primary)] hover:bg-[var(--gms-brand-primary-hover)] focus-visible:outline-[var(--gms-brand-primary)]";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        onClick={() => {
          if (!isLoading) {
            onCancel();
          }
        }}
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
      />

      <form
        onSubmit={handleSubmit}
        noValidate
        style={{ boxShadow: "var(--gms-shadow-popover)" }}
        className="relative z-10 w-full max-w-md rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-6 text-[var(--gms-text-primary)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id={titleId}
              className="text-lg font-semibold text-[var(--gms-text-primary)]"
            >
              {title}
            </h2>
            {description ? (
              <p
                id={descriptionId}
                className="mt-1.5 text-sm leading-relaxed text-[var(--gms-text-secondary)]"
              >
                {description}
              </p>
            ) : null}
          </div>

          <button
            type="button"
            disabled={isLoading}
            onClick={onCancel}
            aria-label={en.ui.confirmDialog.closeAriaLabel}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--gms-text-muted)] transition hover:bg-[var(--gms-bg-surface-hover)] hover:text-[var(--gms-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CloseIcon className="h-4.5 w-4.5" />
          </button>
        </div>

        {requireReason ? (
          <div className="mt-5">
            <label
              htmlFor={reasonInputId}
              className="block text-sm font-medium text-[var(--gms-text-primary)]"
            >
              {reasonLabel}
            </label>
            <textarea
              id={reasonInputId}
              name="reason"
              rows={3}
              required
              disabled={isLoading}
              value={reason}
              placeholder={reasonPlaceholder}
              aria-invalid={Boolean(reasonError)}
              aria-describedby={reasonError ? reasonErrorId : undefined}
              onChange={(event) => {
                setReason(event.target.value);
                if (reasonError) {
                  setReasonError(null);
                }
              }}
              className={`mt-1.5 block w-full rounded-xl border bg-[var(--gms-bg-surface-muted)] px-3 py-2 text-sm text-[var(--gms-text-primary)] placeholder:text-[var(--gms-text-muted)] focus:bg-[var(--gms-bg-surface)] focus:outline-2 focus:outline-offset-0 disabled:cursor-not-allowed disabled:opacity-60 ${
                reasonError
                  ? "border-[var(--gms-status-danger)] focus:outline-[var(--gms-status-danger)]/40"
                  : "border-[var(--gms-border-strong)] focus:border-[var(--gms-brand-primary)] focus:outline-[var(--gms-focus-ring)]"
              }`}
            />
            {reasonError ? (
              <p
                id={reasonErrorId}
                role="alert"
                className="mt-1.5 text-xs font-medium text-[var(--gms-status-danger-text)]"
              >
                {reasonError}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={isLoading}
            onClick={onCancel}
            className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-[var(--gms-border-strong)] bg-[var(--gms-bg-surface)] px-4 py-2 text-sm font-medium text-[var(--gms-text-primary)] transition hover:bg-[var(--gms-bg-surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gms-brand-primary)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {cancelLabel}
          </button>

          <button
            type="submit"
            disabled={isLoading}
            className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white transition focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-65 ${confirmClasses}`}
          >
            {isLoading ? (
              <>
                <SpinnerIcon className="h-4 w-4 animate-spin" />
                <span>{en.ui.common.processing}</span>
              </>
            ) : (
              <span>{confirmLabel}</span>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
