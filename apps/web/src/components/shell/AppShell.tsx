"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  getVisibleNavigationGroups,
  getVisibleNavigationItems,
} from "@/config/navigation";
import type { AuthUser } from "@/lib/api/types";
import { en } from "@/messages/en";
import { SidebarContent } from "./SidebarContent";
import { TopBar } from "./TopBar";

interface AppShellProps {
  user: AuthUser;
  initialUnreadCount?: number;
  children: ReactNode;
}

export function AppShell({
  user,
  initialUnreadCount = 0,
  children,
}: AppShellProps) {
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);

  const visibleGroups = useMemo(
    () =>
      getVisibleNavigationGroups({
        permissions: user.permissions,
        member: user.member,
      }),
    [user.permissions, user.member],
  );

  const visibleItems = useMemo(
    () =>
      getVisibleNavigationItems({
        permissions: user.permissions,
        member: user.member,
      }),
    [user.permissions, user.member],
  );

  useEffect(() => {
    let active = true;

    async function loadUnreadCount() {
      try {
        const response = await fetch("/api/proxy/notifications/unread-count", {
          headers: { Accept: "application/json" },
        });
        if (!response.ok || !active) {
          return;
        }
        const payload = (await response.json()) as {
          success?: boolean;
          data?: { unread?: number };
        };
        if (
          active &&
          payload?.success &&
          typeof payload.data?.unread === "number"
        ) {
          setUnreadCount(payload.data.unread);
        }
      } catch {
        // Keep fallback unread count when backend notifications are unavailable.
      }
    }

    void loadUnreadCount();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isMobileDrawerOpen) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsMobileDrawerOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMobileDrawerOpen]);

  return (
    <div className="flex min-h-screen bg-[var(--gms-bg-canvas)] text-[var(--gms-text-primary)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[var(--gms-brand-primary)] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        {en.shell.brand.skipToContent}
      </a>

      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[240px] lg:shrink-0">
        <SidebarContent groups={visibleGroups} unreadCount={unreadCount} />
      </aside>

      {isMobileDrawerOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={en.shell.header.navigationAriaLabel}
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <button
            type="button"
            aria-label={en.shell.header.closeMenuAriaLabel}
            onClick={() => setIsMobileDrawerOpen(false)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
          />
          <div className="relative z-10 flex h-full w-[260px] max-w-[82vw] shrink-0">
            <SidebarContent
              groups={visibleGroups}
              unreadCount={unreadCount}
              showCloseButton
              onClose={() => setIsMobileDrawerOpen(false)}
              onNavigate={() => setIsMobileDrawerOpen(false)}
            />
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          user={user}
          visibleItems={visibleItems}
          unreadCount={unreadCount}
          onOpenMobileMenu={() => setIsMobileDrawerOpen(true)}
        />

        <main
          id="main-content"
          className="mx-auto w-full max-w-[var(--gms-content-max-width)] flex-1 px-4 py-6 sm:px-6 lg:px-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
