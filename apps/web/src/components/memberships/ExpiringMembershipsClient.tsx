"use client";

import Link from "next/link";
import { useState } from "react";
import {
    EmptyState,
    ErrorState,
    PageHeader,
    StatusBadge,
} from "@/components/ui";
import { useApiQuery } from "@/hooks/useApiQuery";
import { formatPhoneDisplay } from "@/lib/format/phone";
import type {
    ExpiringMembershipItem,
    ExpiringMembershipsResponse,
} from "@/lib/memberships/types";
import { en } from "@/messages/en";
import { MembershipSubNav } from "./MembershipSubNav";

export interface ExpiringMembershipsClientProps {
    canManagePlans: boolean;
}

const EXPIRING_TABS = [
    { id: "7", days: 7, labelKey: "days7" as const },
    { id: "3", days: 3, labelKey: "days3" as const },
    { id: "1", days: 1, labelKey: "days1" as const },
    { id: "0", days: 0, labelKey: "expired" as const },
];

function getItemPhone(item: ExpiringMembershipItem): string | null {
    return item.phone ?? item.memberPhone ?? null;
}

function getItemName(item: ExpiringMembershipItem): string {
    return (
        item.memberName ??
        item.member_name ??
        item.fullName ??
        `Member #${item.memberId ?? item.member_id ?? item.id}`
    );
}

function getItemCode(item: ExpiringMembershipItem): string | null {
    return item.membershipCode ?? item.membership_code ?? null;
}

function getItemPlan(item: ExpiringMembershipItem): string {
    return item.planName ?? item.plan_name ?? en.ui.common.emptyValue;
}

function getItemEndDate(item: ExpiringMembershipItem): string {
    const raw = item.endDate ?? item.end_date;
    return raw ? raw.slice(0, 10) : en.ui.common.emptyValue;
}

function getItemDaysLeft(item: ExpiringMembershipItem): number | null {
    if (typeof item.daysLeft === "number") return item.daysLeft;
    if (typeof item.days_left === "number") return item.days_left;
    return null;
}

export function ExpiringMembershipsClient({
    canManagePlans,
}: ExpiringMembershipsClientProps) {
    const copy = en.memberships.expiring;
    const [selectedDays, setSelectedDays] = useState(7);

    const expiringQuery = useApiQuery<ExpiringMembershipsResponse>({
        path: "memberships/expiring",
        query: { days: selectedDays },
    });

    const items = expiringQuery.data?.expiring ?? [];

    return (
        <div className="space-y-6">
            <PageHeader
                title={copy.title}
                subtitle={copy.subtitle}
                breadcrumbs={[
                    { label: en.memberships.breadcrumbHome, href: "/" },
                    { label: en.memberships.subNav.memberships, href: "/memberships" },
                    { label: en.memberships.subNav.expiring },
                ]}
            />

            <MembershipSubNav canManagePlans={canManagePlans} />

            <div className="flex flex-wrap gap-2">
                {EXPIRING_TABS.map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSelectedDays(tab.days)}
                        className={`min-h-[40px] rounded-xl border px-4 text-sm font-medium transition ${selectedDays === tab.days
                                ? "border-[var(--gms-brand-primary)] bg-[var(--gms-brand-primary-soft)] text-[var(--gms-brand-primary)]"
                                : "border-[var(--gms-border)] bg-[var(--gms-bg-surface)] text-[var(--gms-text-secondary)] hover:bg-[var(--gms-bg-surface-hover)]"
                            }`}
                    >
                        {copy.tabs[tab.labelKey]}
                    </button>
                ))}
            </div>

            <section className="overflow-hidden rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)]">
                {expiringQuery.isLoading ? (
                    <div className="p-6">
                        <div className="h-32 animate-pulse rounded-xl bg-[var(--gms-bg-surface-hover)]" />
                    </div>
                ) : expiringQuery.errorMessage ? (
                    <div className="p-6">
                        <ErrorState
                            message={expiringQuery.errorMessage}
                            onRetry={() => {
                                void expiringQuery.refetch();
                            }}
                            compact
                        />
                    </div>
                ) : items.length === 0 ? (
                    <div className="p-6">
                        <EmptyState
                            title={copy.emptyTitle}
                            description={copy.emptyDescription}
                            compact
                        />
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-[var(--gms-border)] text-sm">
                            <thead className="bg-[var(--gms-bg-surface-muted)]">
                                <tr>
                                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                        {copy.columns.member}
                                    </th>
                                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                        {copy.columns.phone}
                                    </th>
                                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                        {copy.columns.plan}
                                    </th>
                                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                        {copy.columns.endDate}
                                    </th>
                                    <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-[var(--gms-text-secondary)]">
                                        {copy.columns.daysLeft}
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--gms-border)]">
                                {items.map((item) => {
                                    const phone = getItemPhone(item);
                                    const code = getItemCode(item);
                                    const daysLeft = getItemDaysLeft(item);
                                    return (
                                        <tr key={item.id} className="hover:bg-[var(--gms-bg-surface-muted)]/60">
                                            <td className="px-4 py-3">
                                                <Link
                                                    href={`/memberships/${item.id}`}
                                                    className="font-medium text-[var(--gms-brand-primary)] hover:underline"
                                                >
                                                    {getItemName(item)}
                                                </Link>
                                                {code ? (
                                                    <p className="font-mono text-xs text-[var(--gms-text-secondary)]">
                                                        {code}
                                                    </p>
                                                ) : null}
                                            </td>
                                            <td className="px-4 py-3">
                                                {phone ? (
                                                    <a
                                                        href={`tel:${phone}`}
                                                        className="inline-flex min-h-[34px] items-center rounded-lg border border-[var(--gms-border)] px-2.5 text-xs font-medium tabular-nums text-[var(--gms-text-primary)] hover:bg-[var(--gms-bg-surface-hover)]"
                                                    >
                                                        {formatPhoneDisplay(phone)}
                                                    </a>
                                                ) : (
                                                    en.ui.common.emptyValue
                                                )}
                                            </td>
                                            <td className="px-4 py-3">{getItemPlan(item)}</td>
                                            <td className="px-4 py-3 tabular-nums">
                                                {getItemEndDate(item)}
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                                {daysLeft === null ? (
                                                    en.ui.common.emptyValue
                                                ) : daysLeft < 0 ? (
                                                    <StatusBadge
                                                        status="expired"
                                                        label={copy.expiredLabel}
                                                    />
                                                ) : daysLeft === 0 ? (
                                                    <StatusBadge
                                                        status="pending"
                                                        label={copy.todayLabel}
                                                        tone="warning"
                                                    />
                                                ) : (
                                                    <span className="font-medium tabular-nums">
                                                        {daysLeft} {copy.daysSuffix}
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}