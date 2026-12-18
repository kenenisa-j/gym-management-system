"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  isNavItemActive,
  type VisibleNavGroup,
} from "@/config/navigation";
import { en } from "@/messages/en";
import { BarbellIcon, CloseIcon, NavIcon } from "./ShellIcons";

interface SidebarContentProps {
  groups: VisibleNavGroup[];
  unreadCount: number;
  onNavigate?: () => void;
  showCloseButton?: boolean;
  onClose?: () => void;
}

export function SidebarContent({
  groups,
  unreadCount,
  onNavigate,
  showCloseButton = false,
  onClose,
}: SidebarContentProps) {
  const pathname = usePathname() ?? "/";

  return (
    <div
      style={{
        background:
          "linear-gradient(180deg, var(--gms-sidebar-from) 0%, var(--gms-sidebar-to) 100%)",
      }}
      className="flex h-full w-full flex-col border-r border-[var(--gms-sidebar-border)] text-[var(--gms-nav-inactive)]"
    >
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--gms-sidebar-border)] px-4">
        <Link
          href="/"
          onClick={onNavigate}
          className="flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--gms-nav-active)] text-white shadow-sm shadow-blue-950/50">
            <BarbellIcon className="h-5 w-5" />
          </span>
          <div className="leading-tight">
            <span className="block text-base font-bold tracking-tight text-white">
              {en.shell.brand.shortName}
            </span>
            <span className="block text-[11px] font-medium text-slate-400">
              {en.shell.brand.subtitle}
            </span>
          </div>
        </Link>

        {showCloseButton && onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label={en.shell.header.closeMenuAriaLabel}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-300 transition hover:bg-[var(--gms-nav-hover-bg)] hover:text-white focus-visible:outline-2 focus-visible:outline-white lg:hidden"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        ) : null}
      </div>

      <nav
        aria-label={en.shell.header.navigationAriaLabel}
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
      >
        {groups.map((group) => (
          <div key={group.id}>
            <p className="px-3 pb-1.5 text-[11px] font-semibold tracking-wider text-[var(--gms-nav-group-label)] uppercase">
              {group.label}
            </p>
            <ul className="space-y-1">
              {group.items.map((item) => {
                const active = isNavItemActive(item.href, pathname);
                const badgeCount =
                  item.showUnreadBadge && unreadCount > 0 ? unreadCount : 0;

                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-[40px] items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${active
                        ? "bg-[var(--gms-nav-active)] text-[var(--gms-nav-active-text)] shadow-sm shadow-blue-950/40"
                        : "text-[var(--gms-nav-inactive)] hover:bg-[var(--gms-nav-hover-bg)] hover:text-white"
                        }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <NavIcon
                          name={item.icon}
                          className={`h-4.5 w-4.5 shrink-0 ${active ? "text-white" : "text-slate-400"
                            }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>

                      {badgeCount > 0 ? (
                        <span
                          aria-label={`${badgeCount} ${en.shell.header.unreadCountSuffix}`}
                          className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-[var(--gms-badge-notification)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white tabular-nums"
                        >
                          {badgeCount > 99 ? "99+" : badgeCount}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}
