"use client";

import { useEffect, useState } from "react";
import { en } from "@/messages/en";
import { MoonIcon, SunIcon } from "./ShellIcons";

const THEME_STORAGE_KEY = "gms-theme";

type ThemeMode = "light" | "dark";

function applyThemeToDocument(theme: ThemeMode) {
  if (typeof document === "undefined") {
    return;
  }
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(theme);
  root.setAttribute("data-theme", theme);
}

function readPreferredTheme(): ThemeMode {
  if (typeof window === "undefined") {
    return "light";
  }
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "dark" || stored === "light") {
      return stored;
    }
  } catch {
    // Ignore storage access errors.
  }

  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  ) {
    return "dark";
  }
  return "light";
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const initial = readPreferredTheme();
    applyThemeToDocument(initial);
    // Sync DOM-derived initial theme once mounted to avoid SSR/client mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTheme(initial);
    setMounted(true);
  }, []);

  function handleToggle() {
    const nextTheme: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    applyThemeToDocument(nextTheme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Ignore storage access errors.
    }
  }

  const isDark = mounted && theme === "dark";

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-pressed={isDark}
      aria-label={
        isDark
          ? en.shell.header.themeToggleToLight
          : en.shell.header.themeToggleToDark
      }
      className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] text-[var(--gms-text-secondary)] transition hover:bg-[var(--gms-bg-surface-hover)] hover:text-[var(--gms-text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gms-brand-primary)]"
    >
      {isDark ? (
        <SunIcon className="h-4.5 w-4.5" />
      ) : (
        <MoonIcon className="h-4.5 w-4.5" />
      )}
    </button>
  );
}
