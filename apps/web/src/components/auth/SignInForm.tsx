
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { validateSignInInput } from "@/lib/auth/validation";
import { en } from "@/messages/en";
import {
  ArrowRightIcon,
  BarbellIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MailUserIcon,
  SpinnerIcon,
} from "./AuthIcons";
import { RoleAccessGrid } from "./RoleAccessGrid";

interface LoginApiResponse {
  success: boolean;
  message?: string;
  error?: {
    code?: string;
    fieldErrors?: Record<string, string>;
  };
}

export function SignInForm() {
  const router = useRouter();
  const submittingRef = useRef(false);

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    identifier?: string;
    password?: string;
  }>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submittingRef.current) {
      return;
    }

    const clientErrors = validateSignInInput({ identifier, password });

    if (clientErrors.identifier || clientErrors.password) {
      setFieldErrors(clientErrors);
      setFormError(null);
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setFormError(null);
    setFieldErrors({});

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          rememberMe,
        }),
      });

      let payload: LoginApiResponse | null = null;

      try {
        payload = (await response.json()) as LoginApiResponse;
      } catch {
        payload = null;
      }

      if (!response.ok || !payload?.success) {
        if (payload?.error?.fieldErrors) {
          setFieldErrors({
            identifier: payload.error.fieldErrors.identifier,
            password: payload.error.fieldErrors.password,
          });
        }

        setFormError(payload?.message ?? en.auth.errors.UNKNOWN_ERROR);
        return;
      }

      router.replace("/");
      router.refresh();
    } catch {
      setFormError(en.auth.errors.NETWORK_ERROR);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <section
      aria-label={en.auth.signIn.title}
      className="flex min-h-dvh flex-col items-center justify-between bg-[#f4f7fb] px-5 py-7 sm:px-8 sm:py-8 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:px-8 lg:py-5 xl:px-12"
    >
      <div className="flex w-full max-w-[440px] flex-1 flex-col items-center justify-center">

        <div className="w-full rounded-2xl border border-slate-200/90 bg-white p-6 shadow-lg shadow-slate-900/5 sm:p-7 lg:p-6">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              {en.auth.signIn.title}
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              {en.auth.signIn.subtitle}
            </p>
          </div>

          {formError ? (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {formError}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-3.5">
            <div>
              <label
                htmlFor="signin-identifier"
                className="block text-sm font-medium text-slate-700"
              >
                {en.auth.signIn.identifierLabel}
              </label>

              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                  <MailUserIcon className="h-4.5 w-4.5" />
                </span>

                <input
                  id="signin-identifier"
                  name="identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(fieldErrors.identifier)}
                  aria-describedby={
                    fieldErrors.identifier
                      ? "signin-identifier-error"
                      : undefined
                  }
                  placeholder={en.auth.signIn.identifierPlaceholder}
                  onChange={(event) => {
                    setIdentifier(event.target.value);

                    if (fieldErrors.identifier) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        identifier: undefined,
                      }));
                    }
                  }}
                  className={`block w-full rounded-xl border bg-slate-50/50 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-2 focus:outline-offset-0 disabled:cursor-not-allowed disabled:opacity-60 ${fieldErrors.identifier
                    ? "border-red-400 focus:outline-red-500"
                    : "border-slate-200 focus:border-[#1d63ed] focus:outline-[#1d63ed]/30"
                    }`}
                />
              </div>

              {fieldErrors.identifier ? (
                <p
                  id="signin-identifier-error"
                  className="mt-1.5 text-xs font-medium text-red-600"
                >
                  {fieldErrors.identifier}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="signin-password"
                className="block text-sm font-medium text-slate-700"
              >
                {en.auth.signIn.passwordLabel}
              </label>

              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                  <LockIcon className="h-4.5 w-4.5" />
                </span>

                <input
                  id="signin-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={
                    fieldErrors.password
                      ? "signin-password-error"
                      : undefined
                  }
                  placeholder={en.auth.signIn.passwordPlaceholder}
                  onChange={(event) => {
                    setPassword(event.target.value);

                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        password: undefined,
                      }));
                    }
                  }}
                  className={`block w-full rounded-xl border bg-slate-50/50 py-2.5 pr-11 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-2 focus:outline-offset-0 disabled:cursor-not-allowed disabled:opacity-60 ${fieldErrors.password
                    ? "border-red-400 focus:outline-red-500"
                    : "border-slate-200 focus:border-[#1d63ed] focus:outline-[#1d63ed]/30"
                    }`}
                />

                <button
                  type="button"
                  disabled={isSubmitting}
                  aria-label={
                    showPassword
                      ? en.auth.signIn.hidePasswordAriaLabel
                      : en.auth.signIn.showPasswordAriaLabel
                  }
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-xl text-slate-400 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1d63ed] disabled:cursor-not-allowed"
                >
                  {showPassword ? (
                    <EyeOffIcon className="h-4.5 w-4.5" />
                  ) : (
                    <EyeIcon className="h-4.5 w-4.5" />
                  )}
                </button>
              </div>

              {fieldErrors.password ? (
                <p
                  id="signin-password-error"
                  className="mt-1.5 text-xs font-medium text-red-600"
                >
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <label
                htmlFor="signin-remember"
                className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-600 select-none"
              >
                <input
                  id="signin-remember"
                  name="rememberMe"
                  type="checkbox"
                  checked={rememberMe}
                  disabled={isSubmitting}
                  onChange={(event) => setRememberMe(event.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#1d63ed] accent-[#1d63ed] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d63ed]"
                />

                <span>{en.auth.signIn.rememberMe}</span>
              </label>

              <Link
                href="/forgot-password"
                className="text-sm font-medium text-[#1d63ed] hover:text-[#1550c6] focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d63ed]"
              >
                {en.auth.signIn.forgotPassword}
              </Link>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1d63ed] px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition hover:bg-[#1653cf] active:bg-[#1245b0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d63ed] disabled:cursor-not-allowed disabled:opacity-65"
            >
              {isSubmitting ? (
                <>
                  <SpinnerIcon className="h-4 w-4 animate-spin" />
                  <span>{en.auth.signIn.submittingButton}</span>
                </>
              ) : (
                <>
                  <span>{en.auth.signIn.submitButton}</span>
                  <ArrowRightIcon className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        </div>

        <RoleAccessGrid />
      </div>

      <footer className="mt-5 text-center text-xs text-slate-400 lg:mt-3">
        {en.app.copyright}
      </footer>
    </section>
  );
}
