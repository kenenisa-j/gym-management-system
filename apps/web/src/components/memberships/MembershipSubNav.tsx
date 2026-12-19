"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { en } from "@/messages/en";

export interface MembershipSubNavProps {
    canManagePlans: boolean;
}

export function MembershipSubNav({ canManagePlans }: MembershipSubNavProps) {
    const pathname = usePathname();
    const links = [
        { href: "/memberships", label: en.memberships.subNav.memberships },
        { href: "/memberships/expiring", label: en.memberships.subNav.expiring },
        ...(canManagePlans
            ? [{ href: "/memberships/plans", label: en.memberships.subNav.plans }]
            : []),
        { href: "/memberships/offers", label: en.memberships.subNav.offers },
    ];

    return (
        <nav
            aria-label="Memberships sections"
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