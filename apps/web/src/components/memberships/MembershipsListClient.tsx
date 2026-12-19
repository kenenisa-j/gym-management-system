"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import {
  DataTable,
  PageHeader,
  StatusBadge,
  type DataTableColumn,
  type SortDirection,
} from "@/components/ui";
import { useApiQuery } from "@/hooks/useApiQuery";
import { ApiClientError } from "@/lib/api/errors";
import { proxyFetch } from "@/lib/api/proxy-client";
import { formatEtbString, getAddisTodayIso } from "@/lib/members/registration";
import type { PaginatedMembersData } from "@/lib/members/types";
import {
  formatOverlapErrorMessage,
  normalizeNonNegativeMoneyString,
  toApiMoneyNumber,
} from "@/lib/memberships/helpers";
import type {
  MembershipRecord,
  MembershipResponse,
  MembershipSortBy,
  MembershipStatus,
  PaginatedMembershipsData,
  PaginatedOffersData,
  PaginatedPlansData,
} from "@/lib/memberships/types";
import { en } from "@/messages/en";
import { MembershipSubNav } from "./MembershipSubNav";

export interface MembershipsListClientProps {
  canManageMemberships: boolean;
  canManagePlans: boolean;
}

const STATUS_OPTIONS: readonly MembershipStatus[] = [
  "active",
  "upcoming",
  "frozen",
  "expired",
  "cancelled",
];

function resolveMemberName(row: MembershipRecord): string {
  return (
    row.member?.fullName ??
    row.memberFullName ??
    row.memberName ??
    `Member #${row.memberId}`
  );
}

function resolveMemberCode(row: MembershipRecord): string | null {
  return row.member?.membershipCode ?? row.membershipCode ?? null;
}

export function MembershipsListClient({
  canManageMemberships,
  canManagePlans,
}: MembershipsListClientProps) {
  const router = useRouter();
  const copy = en.memberships.list;
  const assignCopy = en.memberships.assign;
  const today = useMemo(() => getAddisTodayIso(), []);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [statusFilter, setStatusFilter] = useState<MembershipStatus | "">("");
  const [sortBy, setSortBy] = useState<MembershipSortBy>("startDate");
  const [sortOrder, setSortOrder] = useState<SortDirection>("desc");

  const [assignOpen, setAssignOpen] = useState(false);
  const [memberId, setMemberId] = useState("");
  const [planId, setPlanId] = useState("");
  const [offerId, setOfferId] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [priceOverride, setPriceOverride] = useState("");
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assignSuccess, setAssignSuccess] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);

  const membershipsQuery = useApiQuery<PaginatedMembershipsData>({
    path: "memberships",
    query: {
      page,
      limit,
      status: statusFilter || undefined,
      sortBy,
      sortOrder,
    },
  });

  const membersQuery = useApiQuery<PaginatedMembersData>({
    path: "members",
    query: { limit: 100, sortBy: "fullName", sortOrder: "asc" },
    enabled: assignOpen && canManageMemberships,
  });

  const plansQuery = useApiQuery<PaginatedPlansData>({
    path: "plans",
    query: { limit: 100, isActive: true },
    enabled: assignOpen && canManageMemberships,
  });

  const offersQuery = useApiQuery<PaginatedOffersData>({
    path: "plans/offers",
    query: { limit: 100, isActive: true },
    enabled: assignOpen && canManageMemberships,
  });

  async function handleAssign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (assigning) return;

    if (!memberId || !planId) {
      setAssignError(assignCopy.validationPlan);
      return;
    }

    let priceOverrideNum: number | undefined;
    if (canManagePlans && priceOverride.trim()) {
      const normalized = normalizeNonNegativeMoneyString(priceOverride);
      if (!normalized) {
        setAssignError(en.memberships.detail.dialogs.validationPrice);
        return;
      }
      priceOverrideNum = toApiMoneyNumber(normalized);
    }

    setAssigning(true);
    setAssignError(null);
    setAssignSuccess(null);

    try {
      await proxyFetch<MembershipResponse>({
        path: "memberships",
        method: "POST",
        body: {
          memberId,
          planId,
          offerId: offerId || null,
          startDate: startDate || undefined,
          ...(priceOverrideNum !== undefined
            ? { priceOverride: priceOverrideNum }
            : {}),
        },
      });
      setAssignOpen(false);
      setMemberId("");
      setPlanId("");
      setOfferId("");
      setPriceOverride("");
      setAssignSuccess(assignCopy.successMessage);
      await membershipsQuery.refetch();
    } catch (caught) {
      setAssignError(
        caught instanceof ApiClientError
          ? formatOverlapErrorMessage(caught)
          : en.auth.errors.UNKNOWN_ERROR,
      );
    } finally {
      setAssigning(false);
    }
  }

  const columns = useMemo<readonly DataTableColumn<MembershipRecord>[]>(
    () => [
      {
        key: "member",
        header: copy.columns.member,
        renderCell: (row) => {
          const code = resolveMemberCode(row);
          return (
            <div>
              <p className="font-medium text-[var(--gms-text-primary)]">
                {resolveMemberName(row)}
              </p>
              {code ? (
                <p className="font-mono text-xs text-[var(--gms-brand-primary)]">
                  {code}
                </p>
              ) : null}
            </div>
          );
        },
      },
      {
        key: "planName",
        header: copy.columns.plan,
        renderCell: (row) => (
          <div>
            <p className="font-medium">{row.planName}</p>
            <p className="text-xs text-[var(--gms-text-secondary)]">
              {row.durationDays} {en.memberships.plans.daysSuffix}
            </p>
          </div>
        ),
      },
      {
        key: "startDate",
        header: copy.columns.dates,
        sortKey: "startDate",
        renderCell: (row) => (
          <span className="whitespace-nowrap tabular-nums text-[var(--gms-text-secondary)]">
            {row.startDate.slice(0, 10)} – {row.endDate.slice(0, 10)}
          </span>
        ),
      },
      {
        key: "priceCharged",
        header: copy.columns.price,
        align: "right",
        renderCell: (row) => (
          <span className="font-medium tabular-nums">
            {formatEtbString(row.priceCharged)}
          </span>
        ),
      },
      {
        key: "status",
        header: copy.columns.status,
        renderCell: (row) => <StatusBadge status={row.status} />,
      },
      {
        key: "actions",
        header: copy.columns.actions,
        align: "right",
        renderCell: (row) => (
          <Link
            href={`/memberships/${row.id}`}
            onClick={(event) => event.stopPropagation()}
            className="inline-flex rounded-lg border border-[var(--gms-border)] px-3 py-1 text-xs font-medium hover:bg-[var(--gms-bg-surface-hover)]"
          >
            {copy.viewButton}
          </Link>
        ),
      },
    ],
    [copy],
  );

  const inputClass =
    "block h-10 w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm focus:border-[var(--gms-brand-primary)] focus:outline-none";

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.title}
        subtitle={copy.subtitle}
        breadcrumbs={[
          { label: en.memberships.breadcrumbHome, href: "/" },
          { label: copy.title },
        ]}
        actions={
          canManageMemberships ? (
            <button
              type="button"
              onClick={() => {
                setAssignOpen((prev) => !prev);
                setAssignError(null);
              }}
              className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--gms-brand-primary-hover)]"
            >
              {copy.assignButton}
            </button>
          ) : undefined
        }
      />

      <MembershipSubNav canManagePlans={canManagePlans} />

      {assignSuccess ? (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-[var(--gms-status-positive)]/30 bg-[var(--gms-status-positive-bg)] p-3.5 text-sm text-[var(--gms-status-positive-text)]"
        >
          <span>{assignSuccess}</span>
          <button
            type="button"
            onClick={() => setAssignSuccess(null)}
            className="text-xs font-semibold underline"
          >
            {en.ui.common.clear}
          </button>
        </div>
      ) : null}

      {assignOpen && canManageMemberships ? (
        <form
          onSubmit={(event) => {
            void handleAssign(event);
          }}
          className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-5"
        >
          <h2 className="text-base font-semibold">{assignCopy.heading}</h2>
          {assignError ? (
            <p
              role="alert"
              className="rounded-xl border border-[var(--gms-status-danger)]/30 bg-[var(--gms-status-danger-bg)] p-3 text-sm text-[var(--gms-status-danger-text)]"
            >
              {assignError}
            </p>
          ) : null}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-sm font-medium">
                {en.memberships.detail.memberLabel} *
              </label>
              <select
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
                className={inputClass}
              >
                <option value="">Select member</option>
                {(membersQuery.data?.items ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.membershipCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">
                {assignCopy.planLabel} *
              </label>
              <select
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
                className={inputClass}
              >
                <option value="">Select plan</option>
                {(plansQuery.data?.items ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatEtbString(p.price)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">
                {assignCopy.offerLabel}
              </label>
              <select
                value={offerId}
                onChange={(e) => setOfferId(e.target.value)}
                className={inputClass}
              >
                <option value="">{assignCopy.noOfferOption}</option>
                {(offersQuery.data?.items ?? []).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">
                {assignCopy.startDateLabel}
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={inputClass}
              />
            </div>
            {canManagePlans ? (
              <div>
                <label className="mb-1 block text-sm font-medium">
                  {assignCopy.priceOverrideLabel}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={priceOverride}
                  onChange={(e) => setPriceOverride(e.target.value)}
                  className={inputClass}
                />
              </div>
            ) : null}
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={assigning}
              className="min-h-[40px] rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-50"
            >
              {assigning ? assignCopy.submittingButton : assignCopy.submitButton}
            </button>
            <button
              type="button"
              onClick={() => setAssignOpen(false)}
              className="min-h-[40px] rounded-xl border border-[var(--gms-border)] px-4 text-sm font-medium"
            >
              {en.ui.common.cancel}
            </button>
          </div>
        </form>
      ) : null}

      <DataTable
        columns={columns}
        rows={membershipsQuery.data?.items ?? []}
        getRowKey={(row) => row.id}
        isLoading={membershipsQuery.isLoading}
        errorMessage={membershipsQuery.errorMessage}
        onRetry={() => {
          void membershipsQuery.refetch();
        }}
        emptyTitle={copy.emptyTitle}
        emptyDescription={copy.emptyDescription}
        pagination={membershipsQuery.data?.pagination}
        onPageChange={setPage}
        onLimitChange={(next) => {
          setLimit(next);
          setPage(1);
        }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(key, order) => {
          setSortBy(key as MembershipSortBy);
          setSortOrder(order);
          setPage(1);
        }}
        onRowClick={(row) => {
          router.push(`/memberships/${row.id}`);
        }}
        filters={
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as MembershipStatus | "");
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-3 text-sm"
          >
            <option value="">{copy.filterAllStatuses}</option>
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {en.ui.statuses[status]}
              </option>
            ))}
          </select>
        }
      />
    </div>
  );
}