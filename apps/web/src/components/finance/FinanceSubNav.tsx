"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { en } from "@/messages/en";

export interface FinanceSubNavProps {
    canViewFinance: boolean;
    canManageExpenses: boolean;
}

export function FinanceSubNav({
    canViewFinance,
    canManageExpenses,
}: FinanceSubNavProps) {
    const pathname = usePathname();
    const copy = en.finance.subNav;

    const links = [
        ...(canViewFinance
            ? [
                { href: "/finance", label: copy.overview },
                { href: "/finance/outstanding", label: copy.outstanding },
            ]
            : []),
        ...(canManageExpenses
            ? [{ href: "/expenses", label: copy.expenses }]
            : []),
    ];

    if (links.length <= 1) return null;

    return (
        <nav
            aria-label={copy.ariaLabel}
            className="flex gap-1 overflow-x-auto border-b border-[var(--gms-border)] pb-px"
        >
            {links.map((item) => {
                const isActive = pathname === item.href;
                return (
                    <Link
                        key={item.href}
                        href={item.href}
                        className={`inline-flex min-h-[40px] shrink-0 items-center border-b-2 px-4 text-sm font-medium transition ${isActive
                                ? "border-[var(--gms-brand-primary)] text-[var(--gms-brand-primary)]"
                                : "border-transparent text-[var(--gms-text-secondary)] hover:text-[var(--gms-text-primary)]"
                            }`}
                    >
                        {item.label}
                    </Link>
                );
            })}
        </nav>
    );
}