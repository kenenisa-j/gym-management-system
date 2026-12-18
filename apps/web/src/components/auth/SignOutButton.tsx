"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { en } from "@/messages/en";
import { SpinnerIcon } from "./AuthIcons";

export function SignOutButton() {
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSignOut() {
    if (isSigningOut) return;
    setIsSigningOut(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
      });

      if (!response.ok) {
        setErrorMessage(en.home.signOutFailed);
        setIsSigningOut(false);
        return;
      }

      router.replace("/login");
      router.refresh();
    } catch {
      setErrorMessage(en.home.signOutFailed);
      setIsSigningOut(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        disabled={isSigningOut}
        onClick={handleSignOut}
        className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d63ed] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSigningOut ? <SpinnerIcon className="h-4 w-4 animate-spin" /> : null}
        <span>
          {isSigningOut ? en.home.signingOutButton : en.home.signOutButton}
        </span>
      </button>
      {errorMessage ? (
        <p role="alert" className="text-xs text-red-600">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
