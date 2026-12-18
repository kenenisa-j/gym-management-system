"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { validateIdentifier } from "@/lib/auth/validation";
import { en } from "@/messages/en";
import {
  ArrowRightIcon,
  BarbellIcon,
  LockIcon,
  MailUserIcon,
  SpinnerIcon,
} from "./AuthIcons";

interface ResetApiResponse {
  success: boolean;
  message?: string;
  error?: {
    fieldErrors?: Record<string, string>;
  };
}

export function ForgotPasswordForm() {
  const [step, setStep] = useState<"request" | "confirm" | "done">("request");
  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleRequestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    const identifierError = validateIdentifier(identifier);
    if (identifierError) {
      setFieldErrors({ identifier: identifierError });
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setFieldErrors({});

    try {
      const response = await fetch("/api/auth/password-reset/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: identifier.trim() }),
      });

      const payload = (await response.json().catch(() => null)) as
        | ResetApiResponse
        | null;

      if (!response.ok || !payload?.success) {
        if (payload?.error?.fieldErrors) {
          setFieldErrors(payload.error.fieldErrors);
        }
        setErrorMessage(payload?.message ?? en.auth.errors.UNKNOWN_ERROR);
        return;
      }

      setStatusMessage(en.auth.forgotPassword.requestSuccess);
      setStep("confirm");
    } catch {
      setErrorMessage(en.auth.errors.NETWORK_ERROR);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleConfirmReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    const errors: Record<string, string> = {};
    const identifierError = validateIdentifier(identifier);
    if (identifierError) errors.identifier = identifierError;
    if (code.trim().length === 0) errors.code = en.auth.validation.codeRequired;
    if (newPassword.length < 8) {
      errors.newPassword = en.auth.validation.newPasswordMinLength;
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setFieldErrors({});

    try {
      const response = await fetch("/api/auth/password-reset/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: identifier.trim(),
          code: code.trim(),
          newPassword,
        }),
      });

      const payload = (await response.json().catch(() => null)) as
        | ResetApiResponse
        | null;

      if (!response.ok || !payload?.success) {
        if (payload?.error?.fieldErrors) {
          setFieldErrors(payload.error.fieldErrors);
        }
        setErrorMessage(payload?.message ?? en.auth.errors.UNKNOWN_ERROR);
        return;
      }

      setStatusMessage(en.auth.forgotPassword.resetSuccess);
      setStep("done");
    } catch {
      setErrorMessage(en.auth.errors.NETWORK_ERROR);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#f4f7fb] px-5 py-10">
      <div className="mb-6 flex flex-col items-center text-center">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#1d63ed] text-white shadow-sm shadow-blue-600/25">
          <BarbellIcon className="h-5 w-5" />
        </span>
        <span className="mt-2.5 text-lg font-bold tracking-tight text-slate-900">
          {en.auth.brand.shortName}
        </span>
        <span className="text-xs font-medium text-slate-500">
          {en.auth.brand.productName}
        </span>
      </div>

      <div className="w-full max-w-[440px] rounded-2xl border border-slate-200/90 bg-white p-6 shadow-lg shadow-slate-900/5 sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {en.auth.forgotPassword.title}
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
          {en.auth.forgotPassword.subtitle}
        </p>

        {errorMessage ? (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {errorMessage}
          </div>
        ) : null}

        {statusMessage ? (
          <div
            role="status"
            className="mt-5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-sm text-blue-800"
          >
            {statusMessage}
          </div>
        ) : null}

        {step === "request" ? (
          <form onSubmit={handleRequestCode} noValidate className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="reset-identifier"
                className="block text-sm font-medium text-slate-700"
              >
                {en.auth.forgotPassword.identifierLabel}
              </label>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                  <MailUserIcon className="h-4.5 w-4.5" />
                </span>
                <input
                  id="reset-identifier"
                  type="text"
                  value={identifier}
                  disabled={isSubmitting}
                  placeholder={en.auth.forgotPassword.identifierPlaceholder}
                  onChange={(event) => {
                    setIdentifier(event.target.value);
                    setFieldErrors({});
                  }}
                  className="block w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1d63ed] focus:bg-white focus:outline-2 focus:outline-[#1d63ed]/30"
                />
              </div>
              {fieldErrors.identifier ? (
                <p className="mt-1.5 text-xs font-medium text-red-600">
                  {fieldErrors.identifier}
                </p>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1d63ed] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1653cf] disabled:cursor-not-allowed disabled:opacity-65"
            >
              {isSubmitting ? (
                <>
                  <SpinnerIcon className="h-4 w-4 animate-spin" />
                  <span>{en.auth.forgotPassword.requestingButton}</span>
                </>
              ) : (
                <>
                  <span>{en.auth.forgotPassword.requestButton}</span>
                  <ArrowRightIcon className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        ) : null}

        {step === "confirm" ? (
          <form onSubmit={handleConfirmReset} noValidate className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="reset-code"
                className="block text-sm font-medium text-slate-700"
              >
                {en.auth.forgotPassword.codeLabel}
              </label>
              <input
                id="reset-code"
                type="text"
                inputMode="numeric"
                value={code}
                disabled={isSubmitting}
                placeholder={en.auth.forgotPassword.codePlaceholder}
                onChange={(event) => {
                  setCode(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, code: "" }));
                }}
                className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1d63ed] focus:bg-white focus:outline-2 focus:outline-[#1d63ed]/30"
              />
              {fieldErrors.code ? (
                <p className="mt-1.5 text-xs font-medium text-red-600">
                  {fieldErrors.code}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="reset-new-password"
                className="block text-sm font-medium text-slate-700"
              >
                {en.auth.forgotPassword.newPasswordLabel}
              </label>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                  <LockIcon className="h-4.5 w-4.5" />
                </span>
                <input
                  id="reset-new-password"
                  type="password"
                  value={newPassword}
                  disabled={isSubmitting}
                  placeholder={en.auth.forgotPassword.newPasswordPlaceholder}
                  onChange={(event) => {
                    setNewPassword(event.target.value);
                    setFieldErrors((prev) => ({ ...prev, newPassword: "" }));
                  }}
                  className="block w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1d63ed] focus:bg-white focus:outline-2 focus:outline-[#1d63ed]/30"
                />
              </div>
              {fieldErrors.newPassword ? (
                <p className="mt-1.5 text-xs font-medium text-red-600">
                  {fieldErrors.newPassword}
                </p>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1d63ed] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1653cf] disabled:cursor-not-allowed disabled:opacity-65"
            >
              {isSubmitting ? (
                <>
                  <SpinnerIcon className="h-4 w-4 animate-spin" />
                  <span>{en.auth.forgotPassword.confirmingButton}</span>
                </>
              ) : (
                <span>{en.auth.forgotPassword.confirmButton}</span>
              )}
            </button>
          </form>
        ) : null}

        <div className="mt-6 text-center">
          <Link
            href="/login"
            className="text-sm font-medium text-[#1d63ed] hover:text-[#1550c6]"
          >
            {en.auth.forgotPassword.backToSignIn}
          </Link>
        </div>
      </div>

      <footer className="mt-8 text-center text-xs text-slate-400">
        {en.app.copyright}
      </footer>
    </main>
  );
}
