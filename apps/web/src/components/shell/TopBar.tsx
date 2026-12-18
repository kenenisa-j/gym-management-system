"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { NavItemConfig } from "@/config/navigation";
import type { AuthUser } from "@/lib/api/types";
import { en } from "@/messages/en";
import {
  BellIcon,
  ChevronDownIcon,
  LogoutIcon,
  MenuIcon,
  NavIcon,
  SearchIcon,
  SpinnerIcon,
} from "./ShellIcons";
import { ThemeToggle } from "./ThemeToggle";

interface TopBarProps {
  user: AuthUser;
  visibleItems: NavItemConfig[];
  unreadCount: number;
  onOpenMobileMenu: () => void;
}

export function getUserInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) {
    return "U";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function TopBar({
  user,
  visibleItems,
  unreadCount,
  onOpenMobileMenu,
}: TopBarProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const searchBoxRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const matchingRoutes = useMemo(() => {
    if (trimmedQuery.length === 0) {
      return [];
    }
    return visibleItems
      .filter(
        (item) =>
          item.label.toLowerCase().includes(trimmedQuery) ||
          item.description.toLowerCase().includes(trimmedQuery),
      )
      .slice(0, 6);
  }, [trimmedQuery, visibleItems]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      const target = event.target as Node;
      if (searchBoxRef.current && !searchBoxRef.current.contains(target)) {
        setIsSearchOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setIsUserMenuOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsSearchOpen(false);
        setIsUserMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  async function handleSignOut() {
    if (isSigningOut) return;
    setIsSigningOut(true);
    setSignOutError(null);

    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
      });
      if (!response.ok) {
        setSignOutError(en.shell.header.signOutFailed);
        setIsSigningOut(false);
        return;
      }

      setIsUserMenuOpen(false);
      router.replace("/login");
      router.refresh();
    } catch {
      setSignOutError(en.shell.header.signOutFailed);
      setIsSigningOut(false);
    }
  }

  const initials = getUserInitials(user.fullName);

  return (
    <header
      style={{ backgroundColor: "var(--gms-bg-header)" }}
      className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[var(--gms-border)] px-4 backdrop-blur-xs sm:px-6 lg:px-8"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label={en.shell.header.openMenuAriaLabel}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] text-[var(--gms-text-secondary)] transition hover:bg-[var(--gms-bg-surface-hover)] hover:text-[var(--gms-text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gms-brand-primary)] lg:hidden"
        >
          <MenuIcon className="h-5 w-5" />
        </button>

        <div ref={searchBoxRef} className="relative w-full max-w-sm">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-[var(--gms-text-muted)]">
            <SearchIcon className="h-4 w-4" />
          </span>
          <input
            type="search"
            value={searchQuery}
            aria-label={en.shell.header.searchAriaLabel}
            placeholder={en.shell.header.searchPlaceholder}
            onFocus={() => setIsSearchOpen(true)}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              setIsSearchOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && matchingRoutes.length > 0) {
                event.preventDefault();
                setIsSearchOpen(false);
                setSearchQuery("");
                router.push(matchingRoutes[0].href);
              }
            }}
            className="block h-10 w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] pr-3 pl-9 text-sm text-[var(--gms-text-primary)] placeholder:text-[var(--gms-text-muted)] focus:border-[var(--gms-brand-primary)] focus:bg-[var(--gms-bg-surface)] focus:outline-2 focus:outline-offset-0 focus:outline-[var(--gms-focus-ring)]"
          />

          {isSearchOpen && trimmedQuery.length > 0 ? (
            <div
              style={{ boxShadow: "var(--gms-shadow-popover)" }}
              className="absolute right-0 left-0 z-40 mt-1.5 overflow-hidden rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] py-1"
            >
              {matchingRoutes.length > 0 ? (
                <ul>
                  {matchingRoutes.map((item) => (
                    <li key={item.id}>
                      <Link
                        href={item.href}
                        onClick={() => {
                          setIsSearchOpen(false);
                          setSearchQuery("");
                        }}
                        className="flex items-center gap-2.5 px-3 py-2 text-sm text-[var(--gms-text-primary)] transition hover:bg-[var(--gms-bg-surface-hover)]"
                      >
                        <NavIcon
                          name={item.icon}
                          className="h-4 w-4 shrink-0 text-[var(--gms-brand-primary)]"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-medium">{item.label}</p>
                          <p className="truncate text-xs text-[var(--gms-text-secondary)]">
                            {item.description}
                          </p>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-3 py-2.5 text-xs text-[var(--gms-text-secondary)]">
                  {en.shell.header.searchNoResults}
                </p>
              )}
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <ThemeToggle />

        <Link
          href="/notifications"
          aria-label={
            unreadCount > 0
              ? `${en.shell.header.notificationsAriaLabel} (${unreadCount} ${en.shell.header.unreadCountSuffix})`
              : en.shell.header.notificationsAriaLabel
          }
          className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] text-[var(--gms-text-secondary)] transition hover:bg-[var(--gms-bg-surface-hover)] hover:text-[var(--gms-text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gms-brand-primary)]"
        >
          <BellIcon className="h-4.5 w-4.5" />
          {unreadCount > 0 ? (
            <span className="absolute -top-1 -right-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[var(--gms-badge-notification)] px-1 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          ) : null}
        </Link>

        <div ref={userMenuRef} className="relative">
          <button
            type="button"
            aria-expanded={isUserMenuOpen}
            aria-haspopup="menu"
            aria-label={en.shell.header.userMenuAriaLabel}
            onClick={() => setIsUserMenuOpen((prev) => !prev)}
            className="flex min-h-[40px] items-center gap-2.5 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-2 py-1 text-left transition hover:bg-[var(--gms-bg-surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gms-brand-primary)] sm:px-2.5"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--gms-brand-primary)] text-xs font-bold text-white"
            >
              {initials}
            </span>
            <span className="hidden min-w-0 leading-tight sm:block">
              <span className="block max-w-[130px] truncate text-sm font-semibold text-[var(--gms-text-primary)]">
                {user.fullName}
              </span>
              <span className="block max-w-[130px] truncate text-[11px] text-[var(--gms-text-secondary)]">
                {user.role.name}
              </span>
            </span>
            <ChevronDownIcon className="hidden h-4 w-4 shrink-0 text-[var(--gms-text-muted)] sm:block" />
          </button>

          {isUserMenuOpen ? (
            <div
              role="menu"
              style={{ boxShadow: "var(--gms-shadow-popover)" }}
              className="absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-2"
            >
              <div className="rounded-xl bg-[var(--gms-bg-surface-muted)] px-3 py-2.5">
                <p className="text-[11px] font-medium text-[var(--gms-text-secondary)]">
                  {en.shell.header.signedInAs}
                </p>
                <p className="truncate text-sm font-semibold text-[var(--gms-text-primary)]">
                  {user.fullName}
                </p>
                <p className="truncate text-xs text-[var(--gms-text-secondary)]">
                  {user.email ?? user.phone}
                </p>
                <p className="mt-1.5 text-[11px] font-medium text-[var(--gms-text-secondary)]">
                  {en.shell.header.permissionsCountLabel}:{" "}
                  <span className="font-mono font-semibold text-[var(--gms-text-primary)]">
                    {user.permissions.length}
                  </span>
                </p>
              </div>

              <div className="mt-2 border-t border-[var(--gms-border)] pt-2">
                <button
                  type="button"
                  role="menuitem"
                  disabled={isSigningOut}
                  onClick={handleSignOut}
                  className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[var(--gms-status-danger-text)] transition hover:bg-[var(--gms-status-danger-bg)] focus-visible:outline-2 focus-visible:outline-[var(--gms-brand-primary)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSigningOut ? (
                    <SpinnerIcon className="h-4 w-4 animate-spin" />
                  ) : (
                    <LogoutIcon className="h-4 w-4" />
                  )}
                  <span>
                    {isSigningOut
                      ? en.shell.header.signingOut
                      : en.shell.header.signOut}
                  </span>
                </button>
                {signOutError ? (
                  <p role="alert" className="px-3 pt-1 text-xs text-red-600">
                    {signOutError}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
