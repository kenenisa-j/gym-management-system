"use client";

import type { ReactNode } from "react";
import { SearchIcon } from "@/components/shell/ShellIcons";
import { en } from "@/messages/en";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import {
  ArrowUpDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "./UiIcons";

export type SortDirection = "asc" | "desc";

export interface DataTableColumn<TData> {
  key: string;
  header: string;
  sortKey?: string;
  align?: "left" | "right" | "center";
  className?: string;
  renderCell: (row: TData, rowIndex: number) => ReactNode;
}

export interface DataTablePagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface DataTableProps<TData> {
  columns: readonly DataTableColumn<TData>[];
  rows: readonly TData[];
  getRowKey: (row: TData, rowIndex: number) => string;
  isLoading?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  pagination?: DataTablePagination;
  onPageChange?: (nextPage: number) => void;
  onLimitChange?: (nextLimit: number) => void;
  pageSizeOptions?: readonly number[];
  sortBy?: string;
  sortOrder?: SortDirection;
  onSortChange?: (sortKey: string, nextOrder: SortDirection) => void;
  searchValue?: string;
  searchPlaceholder?: string;
  onSearchChange?: (nextSearch: string) => void;
  filters?: ReactNode;
  onRowClick?: (row: TData) => void;
  skeletonRowCount?: number;
  className?: string;
}

export function DataTable<TData>({
  columns,
  rows,
  getRowKey,
  isLoading = false,
  errorMessage = null,
  onRetry,
  emptyTitle,
  emptyDescription,
  emptyAction,
  pagination,
  onPageChange,
  onLimitChange,
  pageSizeOptions = [10, 20, 50],
  sortBy,
  sortOrder = "asc",
  onSortChange,
  searchValue,
  searchPlaceholder = en.ui.dataTable.searchPlaceholder,
  onSearchChange,
  filters,
  onRowClick,
  skeletonRowCount = 5,
  className = "",
}: DataTableProps<TData>) {
  const showToolbar = Boolean(onSearchChange || filters);

  function handleSortClick(columnSortKey: string) {
    if (!onSortChange) {
      return;
    }
    const nextOrder: SortDirection =
      sortBy === columnSortKey && sortOrder === "asc" ? "desc" : "asc";
    onSortChange(columnSortKey, nextOrder);
  }

  const alignClass = (align?: "left" | "right" | "center") => {
    if (align === "right") return "text-right";
    if (align === "center") return "text-center";
    return "text-left";
  };

  const rangeStart =
    pagination && pagination.total > 0
      ? (pagination.page - 1) * pagination.limit + 1
      : 0;
  const rangeEnd =
    pagination && pagination.total > 0
      ? Math.min(pagination.page * pagination.limit, pagination.total)
      : 0;

  return (
    <section
      style={{ boxShadow: "var(--gms-shadow-card)" }}
      className={`overflow-hidden rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] ${className}`}
    >
      {showToolbar ? (
        <div className="flex flex-col gap-3 border-b border-[var(--gms-border)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          {onSearchChange ? (
            <div className="relative w-full sm:max-w-xs">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-[var(--gms-text-muted)]">
                <SearchIcon className="h-4 w-4" />
              </span>
              <input
                type="search"
                value={searchValue ?? ""}
                aria-label={en.ui.dataTable.searchAriaLabel}
                placeholder={searchPlaceholder}
                onChange={(event) => onSearchChange(event.target.value)}
                className="block h-10 w-full rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] pr-3 pl-9 text-sm text-[var(--gms-text-primary)] placeholder:text-[var(--gms-text-muted)] focus:border-[var(--gms-brand-primary)] focus:bg-[var(--gms-bg-surface)] focus:outline-2 focus:outline-offset-0 focus:outline-[var(--gms-focus-ring)]"
              />
            </div>
          ) : (
            <div />
          )}

          {filters ? (
            <div className="flex flex-wrap items-center gap-2">{filters}</div>
          ) : null}
        </div>
      ) : null}

      {errorMessage ? (
        <div className="p-4 sm:p-6">
          <ErrorState message={errorMessage} onRetry={onRetry} compact />
        </div>
      ) : !isLoading && rows.length === 0 ? (
        <div className="p-4 sm:p-6">
          <EmptyState
            title={emptyTitle}
            description={emptyDescription}
            action={emptyAction}
            compact
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-[var(--gms-border)] text-sm">
            <thead className="bg-[var(--gms-bg-surface-muted)]">
              <tr>
                {columns.map((column) => {
                  const isSortable = Boolean(column.sortKey && onSortChange);
                  const isActiveSort = Boolean(
                    column.sortKey && sortBy === column.sortKey,
                  );

                  return (
                    <th
                      key={column.key}
                      scope="col"
                      aria-sort={
                        isActiveSort
                          ? sortOrder === "asc"
                            ? "ascending"
                            : "descending"
                          : isSortable
                            ? "none"
                            : undefined
                      }
                      className={`px-4 py-3 text-xs font-semibold tracking-wide text-[var(--gms-text-secondary)] uppercase ${alignClass(column.align)} ${column.className ?? ""}`}
                    >
                      {isSortable && column.sortKey ? (
                        <button
                          type="button"
                          onClick={() => handleSortClick(column.sortKey!)}
                          aria-label={`${column.header}: ${
                            isActiveSort && sortOrder === "asc"
                              ? en.ui.dataTable.sortDescending
                              : en.ui.dataTable.sortAscending
                          }`}
                          className={`inline-flex items-center gap-1.5 rounded-md transition hover:text-[var(--gms-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--gms-brand-primary)] ${
                            isActiveSort ? "text-[var(--gms-brand-primary)]" : ""
                          }`}
                        >
                          <span>{column.header}</span>
                          <ArrowUpDownIcon className="h-3.5 w-3.5 shrink-0" />
                        </button>
                      ) : (
                        column.header
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody
              aria-busy={isLoading ? "true" : undefined}
              className="divide-y divide-[var(--gms-border)] bg-[var(--gms-bg-surface)]"
            >
              {isLoading
                ? Array.from({ length: skeletonRowCount }).map((_, rowIdx) => (
                    <tr
                      key={`skeleton-${rowIdx}`}
                      aria-label={
                        rowIdx === 0 ? en.ui.dataTable.loadingAriaLabel : undefined
                      }
                    >
                      {columns.map((column) => (
                        <td key={`${column.key}-${rowIdx}`} className="px-4 py-3.5">
                          <div className="h-4 w-3/4 animate-pulse rounded bg-[var(--gms-bg-surface-hover)]" />
                        </td>
                      ))}
                    </tr>
                  ))
                : rows.map((row, rowIndex) => (
                    <tr
                      key={getRowKey(row, rowIndex)}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      className={
                        onRowClick
                          ? "cursor-pointer transition hover:bg-[var(--gms-bg-surface-hover)]"
                          : "transition hover:bg-[var(--gms-bg-surface-muted)]/60"
                      }
                    >
                      {columns.map((column) => (
                        <td
                          key={column.key}
                          className={`px-4 py-3.5 text-[var(--gms-text-primary)] ${alignClass(column.align)} ${column.className ?? ""}`}
                        >
                          {column.renderCell(row, rowIndex)}
                        </td>
                      ))}
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      )}

      {pagination && !errorMessage ? (
        <div className="flex flex-col gap-3 border-t border-[var(--gms-border)] px-4 py-3 text-xs text-[var(--gms-text-secondary)] sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="tabular-nums">
            {en.ui.dataTable.showingPrefix}{" "}
            <span className="font-semibold text-[var(--gms-text-primary)]">
              {rangeStart}–{rangeEnd}
            </span>{" "}
            {en.ui.dataTable.ofText}{" "}
            <span className="font-semibold text-[var(--gms-text-primary)]">
              {pagination.total}
            </span>
          </p>

          <div className="flex flex-wrap items-center gap-3">
            {onLimitChange ? (
              <label className="inline-flex items-center gap-1.5">
                <span>{en.ui.dataTable.rowsPerPage}</span>
                <select
                  value={pagination.limit}
                  onChange={(event) =>
                    onLimitChange(Number(event.target.value))
                  }
                  className="h-8 rounded-lg border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-2 text-xs font-medium text-[var(--gms-text-primary)] focus:border-[var(--gms-brand-primary)] focus:outline-none"
                >
                  {pageSizeOptions.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!onPageChange || pagination.page <= 1 || isLoading}
                onClick={() => onPageChange?.(pagination.page - 1)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-2.5 py-1 font-medium text-[var(--gms-text-primary)] transition hover:bg-[var(--gms-bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ChevronLeftIcon className="h-3.5 w-3.5" />
                <span>{en.ui.dataTable.previousPage}</span>
              </button>

              <span className="px-1.5 font-medium tabular-nums">
                {en.ui.dataTable.pageLabel} {pagination.page}{" "}
                {en.ui.dataTable.ofText} {pagination.totalPages}
              </span>

              <button
                type="button"
                disabled={
                  !onPageChange ||
                  pagination.page >= pagination.totalPages ||
                  isLoading
                }
                onClick={() => onPageChange?.(pagination.page + 1)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] px-2.5 py-1 font-medium text-[var(--gms-text-primary)] transition hover:bg-[var(--gms-bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <span>{en.ui.dataTable.nextPage}</span>
                <ChevronRightIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
