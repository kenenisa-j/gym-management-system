"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import {
  ConfirmDialog,
  DataTable,
  DateText,
  EmptyState,
  ErrorState,
  FileUpload,
  MoneyText,
  PageHeader,
  PermissionGate,
  StatusBadge,
  type DataTableColumn,
  type SortDirection,
} from "@/components/ui";
import type { UploadedFileMetadata } from "@/lib/files/validation";
import { en } from "@/messages/en";

interface DemoTableRow {
  id: string;
  memberName: string;
  planName: string;
  amount: string;
  recordedAt: string;
  status: string;
}

const DEMO_ROWS: readonly DemoTableRow[] = [
  {
    id: "demo-1",
    memberName: "Demo Member One",
    planName: "Monthly Gold",
    amount: "2500.00",
    recordedAt: "2026-12-18T10:15:00.000Z",
    status: "active",
  },
  {
    id: "demo-2",
    memberName: "Demo Member Two",
    planName: "Quarterly Pro",
    amount: "6900.50",
    recordedAt: "2026-12-18T22:30:00.000Z",
    status: "pending",
  },
  {
    id: "demo-3",
    memberName: "Demo Member Three",
    planName: "Student Pass",
    amount: "1200",
    recordedAt: "2026-12-15",
    status: "frozen",
  },
  {
    id: "demo-4",
    memberName: "Demo Member Four",
    planName: "Day Pass",
    amount: "350.00",
    recordedAt: "2026-12-10T06:00:00.000Z",
    status: "expired",
  },
];

const DEMO_STATUS_LIST = [
  "active",
  "verified",
  "pending",
  "frozen",
  "upcoming",
  "expired",
  "voided",
  "cancelled",
  "disabled",
  "suspended",
  "checked_in",
  "checked_out",
  "overridden",
  "rejected",
] as const;

const PERMISSION_PRESETS: Record<
  "owner" | "frontDesk" | "readOnly",
  readonly string[]
> = {
  owner: ["members.read", "payments.record", "finance.view"],
  frontDesk: ["members.read", "payments.record"],
  readOnly: [],
};

export function ComponentsShowcase() {
  const [preset, setPreset] = useState<"owner" | "frontDesk" | "readOnly">(
    "frontDesk",
  );
  const [tableState, setTableState] = useState<
    "normal" | "loading" | "empty" | "error"
  >("normal");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<string>("memberName");
  const [sortOrder, setSortOrder] = useState<SortDirection>("asc");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(2);

  const [isStandardDialogOpen, setIsStandardDialogOpen] = useState(false);
  const [isReasonDialogOpen, setIsReasonDialogOpen] = useState(false);
  const [lastAction, setLastAction] = useState<string | null>(null);

  const grantedPermissions = PERMISSION_PRESETS[preset];

  const columns: readonly DataTableColumn<DemoTableRow>[] = useMemo(
    () => [
      {
        key: "memberName",
        header: "Demo Member",
        sortKey: "memberName",
        renderCell: (row) => (
          <div>
            <p className="font-medium text-[var(--gms-text-primary)]">
              {row.memberName}
            </p>
            <p className="text-xs text-[var(--gms-text-secondary)]">
              {row.planName}
            </p>
          </div>
        ),
      },
      {
        key: "amount",
        header: "Amount",
        sortKey: "amount",
        align: "right",
        renderCell: (row) => <MoneyText amount={row.amount} />,
      },
      {
        key: "recordedAt",
        header: "Recorded (EAT)",
        renderCell: (row) => (
          <DateText value={row.recordedAt} mode="datetime" />
        ),
      },
      {
        key: "status",
        header: "Status",
        renderCell: (row) => <StatusBadge status={row.status} />,
      },
    ],
    [],
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = DEMO_ROWS.filter(
      (row) =>
        q.length === 0 ||
        row.memberName.toLowerCase().includes(q) ||
        row.planName.toLowerCase().includes(q) ||
        row.status.toLowerCase().includes(q),
    );

    const sorted = [...matched].sort((a, b) => {
      const comparison =
        sortBy === "amount"
          ? a.amount.localeCompare(b.amount, undefined, { numeric: true })
          : a.memberName.localeCompare(b.memberName);
      return sortOrder === "asc" ? comparison : -comparison;
    });

    return sorted;
  }, [searchQuery, sortBy, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / limit));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filteredRows.slice(
    (safePage - 1) * limit,
    safePage * limit,
  );

  async function simulatedDemoUpload(
    file: File,
    purpose: "payment_proof" | "expense_receipt" | "avatar" | "logo",
  ): Promise<UploadedFileMetadata> {
    return {
      id: "demo-file-001",
      purpose,
      mime_type: file.type || "application/octet-stream",
      size_bytes: file.size,
      created_at: new Date().toISOString(),
    };
  }

  return (
    <div className="min-h-screen bg-[var(--gms-bg-canvas)] text-[var(--gms-text-primary)]">
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-5 py-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center rounded-full bg-[var(--gms-status-warning-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--gms-status-warning-text)]">
              {en.ui.showcase.badge}
            </span>
            <p className="text-xs text-[var(--gms-text-secondary)]">
              {en.ui.showcase.demoDataNotice}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              href="/login"
              className="inline-flex min-h-[38px] items-center rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--gms-text-primary)] transition hover:bg-[var(--gms-bg-surface-hover)]"
            >
              {en.ui.showcase.backToSignIn}
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-[38px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[var(--gms-brand-primary-hover)]"
            >
              {en.ui.showcase.openDashboard}
            </Link>
          </div>
        </div>

        <PageHeader
          title={en.ui.showcase.title}
          subtitle={en.ui.showcase.subtitle}
        />

        {lastAction ? (
          <div
            role="status"
            className="rounded-xl border border-[var(--gms-brand-primary)]/30 bg-[var(--gms-brand-primary-soft)] px-4 py-2.5 text-sm text-[var(--gms-text-primary)]"
          >
            <span className="font-semibold">
              {en.ui.showcase.controls.lastActionPrefix}:
            </span>{" "}
            {lastAction}
          </div>
        ) : null}

        <section
          style={{ boxShadow: "var(--gms-shadow-card)" }}
          className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-6"
        >
          <h2 className="text-base font-semibold">
            {en.ui.showcase.sections.headerAndPermissions}
          </h2>

          <div className="rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] p-4">
            <PageHeader
              breadcrumbs={[
                { label: en.ui.showcase.demo.breadcrumbHome, href: "/dev/components" },
                { label: en.ui.showcase.demo.breadcrumbSection },
              ]}
              title={en.ui.showcase.demo.sampleHeaderTitle}
              subtitle={en.ui.showcase.demo.sampleHeaderSubtitle}
              actions={
                <PermissionGate
                  permissions={grantedPermissions}
                  requires="payments.record"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setLastAction(en.ui.showcase.demo.sampleActionLabel)
                    }
                    className="inline-flex min-h-[40px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--gms-brand-primary-hover)]"
                  >
                    {en.ui.showcase.demo.sampleActionLabel}
                  </button>
                </PermissionGate>
              }
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[var(--gms-text-secondary)]">
              {en.ui.showcase.permissionPresetLabel}:
            </span>
            {(["owner", "frontDesk", "readOnly"] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreset(key)}
                className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition ${
                  preset === key
                    ? "border-[var(--gms-brand-primary)] bg-[var(--gms-brand-primary)] text-white"
                    : "border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] text-[var(--gms-text-primary)]"
                }`}
              >
                {en.ui.showcase.presets[key]}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--gms-border)] p-3.5 text-sm">
              <PermissionGate
                permissions={grantedPermissions}
                requires="payments.record"
                fallback={
                  <span className="text-[var(--gms-text-secondary)]">
                    payments.record: blocked
                  </span>
                }
              >
                <span className="font-medium text-[var(--gms-status-positive-text)]">
                  {en.ui.showcase.demo.permissionAllowedText}
                </span>
              </PermissionGate>
            </div>

            <div className="rounded-xl border border-[var(--gms-border)] p-3.5 text-sm">
              <PermissionGate
                permissions={grantedPermissions}
                requires="finance.view"
                fallback={
                  <span className="text-[var(--gms-text-secondary)]">
                    {en.ui.showcase.demo.permissionDeniedText}
                  </span>
                }
              >
                <span className="font-medium text-[var(--gms-status-positive-text)]">
                  finance.view: granted
                </span>
              </PermissionGate>
            </div>
          </div>
        </section>

        <section
          style={{ boxShadow: "var(--gms-shadow-card)" }}
          className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-6"
        >
          <h2 className="text-base font-semibold">
            {en.ui.showcase.sections.formattingAndStatuses}
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] p-3.5">
              <p className="text-xs text-[var(--gms-text-secondary)]">
                MoneyText (&quot;1500.00&quot;)
              </p>
              <p className="mt-1 text-lg font-semibold">
                <MoneyText amount="1500.00" />
              </p>
            </div>
            <div className="rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] p-3.5">
              <p className="text-xs text-[var(--gms-text-secondary)]">
                MoneyText (large / null)
              </p>
              <p className="mt-1 text-sm font-semibold">
                <MoneyText amount="9999999999.99" /> / <MoneyText amount={null} />
              </p>
            </div>
            <div className="rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] p-3.5">
              <p className="text-xs text-[var(--gms-text-secondary)]">
                DateText (UTC -&gt; Africa/Addis_Ababa)
              </p>
              <p className="mt-1 text-sm font-semibold">
                <DateText value="2026-12-18T22:30:00.000Z" mode="datetime" />
              </p>
            </div>
            <div className="rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] p-3.5">
              <p className="text-xs text-[var(--gms-text-secondary)]">
                DateText (date-only &amp; time)
              </p>
              <p className="mt-1 text-sm font-semibold">
                <DateText value="2026-12-18" mode="date" /> ·{" "}
                <DateText value="2026-12-18T22:30:00.000Z" mode="time" />
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {DEMO_STATUS_LIST.map((status) => (
              <StatusBadge key={status} status={status} />
            ))}
          </div>
        </section>

        <section
          style={{ boxShadow: "var(--gms-shadow-card)" }}
          className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-6"
        >
          <h2 className="text-base font-semibold">
            {en.ui.showcase.sections.states}
          </h2>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <EmptyState
              title={en.ui.showcase.demo.emptyTitle}
              description={en.ui.showcase.demo.emptyDescription}
            />
            <ErrorState
              message={en.ui.showcase.demo.errorMessage}
              onRetry={() => setLastAction("Retried demo error state")}
            />
          </div>
        </section>

        <section
          style={{ boxShadow: "var(--gms-shadow-card)" }}
          className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-6"
        >
          <h2 className="text-base font-semibold">
            {en.ui.showcase.sections.confirmDialog}
          </h2>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setIsStandardDialogOpen(true)}
              className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--gms-brand-primary-hover)]"
            >
              {en.ui.showcase.controls.openStandardDialog}
            </button>
            <button
              type="button"
              onClick={() => setIsReasonDialogOpen(true)}
              className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gms-status-danger)] px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90"
            >
              {en.ui.showcase.controls.openReasonDialog}
            </button>
          </div>

          <ConfirmDialog
            open={isStandardDialogOpen}
            title={en.ui.showcase.demo.dialogStandardTitle}
            description={en.ui.showcase.demo.dialogStandardDescription}
            onConfirm={() => {
              setIsStandardDialogOpen(false);
              setLastAction("Confirmed standard demo dialog");
            }}
            onCancel={() => setIsStandardDialogOpen(false)}
          />

          <ConfirmDialog
            open={isReasonDialogOpen}
            title={en.ui.showcase.demo.dialogReasonTitle}
            description={en.ui.showcase.demo.dialogReasonDescription}
            variant="destructive"
            requireReason
            reasonLabel={en.ui.showcase.demo.dialogReasonLabel}
            onConfirm={(reason) => {
              setIsReasonDialogOpen(false);
              setLastAction(`Confirmed destructive dialog with reason: "${reason}"`);
            }}
            onCancel={() => setIsReasonDialogOpen(false)}
          />
        </section>

        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold">
              {en.ui.showcase.sections.dataTable}
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {(["normal", "loading", "empty", "error"] as const).map(
                (mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setTableState(mode)}
                    className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition ${
                      tableState === mode
                        ? "border-[var(--gms-brand-primary)] bg-[var(--gms-brand-primary)] text-white"
                        : "border-[var(--gms-border)] bg-[var(--gms-bg-surface)] text-[var(--gms-text-primary)]"
                    }`}
                  >
                    {mode === "normal"
                      ? en.ui.showcase.controls.normalState
                      : mode === "loading"
                        ? en.ui.showcase.controls.loadingState
                        : mode === "empty"
                          ? en.ui.showcase.controls.emptyState
                          : en.ui.showcase.controls.errorState}
                  </button>
                ),
              )}
            </div>
          </div>

          <DataTable
            columns={columns}
            rows={tableState === "empty" ? [] : pagedRows}
            getRowKey={(row) => row.id}
            isLoading={tableState === "loading"}
            errorMessage={
              tableState === "error" ? en.ui.showcase.demo.errorMessage : null
            }
            onRetry={() => setTableState("normal")}
            emptyTitle={en.ui.showcase.demo.emptyTitle}
            emptyDescription={en.ui.showcase.demo.emptyDescription}
            searchValue={searchQuery}
            onSearchChange={(next) => {
              setSearchQuery(next);
              setPage(1);
            }}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSortChange={(nextKey, nextOrder) => {
              setSortBy(nextKey);
              setSortOrder(nextOrder);
            }}
            pagination={{
              page: safePage,
              limit,
              total: tableState === "empty" ? 0 : filteredRows.length,
              totalPages: tableState === "empty" ? 1 : totalPages,
            }}
            pageSizeOptions={[2, 4]}
            onPageChange={setPage}
            onLimitChange={(nextLimit) => {
              setLimit(nextLimit);
              setPage(1);
            }}
          />
        </section>

        <section
          style={{ boxShadow: "var(--gms-shadow-card)" }}
          className="space-y-4 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-6"
        >
          <h2 className="text-base font-semibold">
            {en.ui.showcase.sections.fileUpload}
          </h2>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <FileUpload
              purpose="payment_proof"
              label={en.ui.showcase.demo.uploadLabel}
              uploadHandler={simulatedDemoUpload}
              onUploaded={(meta) =>
                setLastAction(`Demo upload complete (${meta.mime_type})`)
              }
            />
            <FileUpload
              purpose="avatar"
              label={`${en.ui.showcase.demo.uploadLabel} (${en.ui.showcase.controls.disabledState})`}
              disabled
              uploadHandler={simulatedDemoUpload}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
