import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { MoneyText } from "@/components/ui/MoneyText";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { en } from "@/messages/en";

interface SampleMemberRow {
  id: string;
  fullName: string;
  balance: string;
  status: string;
}

const COLUMNS: readonly DataTableColumn<SampleMemberRow>[] = [
  {
    key: "fullName",
    header: "Member",
    sortKey: "fullName",
    renderCell: (row) => row.fullName,
  },
  {
    key: "balance",
    header: "Outstanding",
    align: "right",
    renderCell: (row) => <MoneyText amount={row.balance} />,
  },
  {
    key: "status",
    header: "Status",
    renderCell: (row) => <StatusBadge status={row.status} />,
  },
];

describe("ConfirmDialog", () => {
  it("renders nothing when closed and renders dialog + required reason input when open", () => {
    const closedHtml = renderToStaticMarkup(
      <ConfirmDialog
        open={false}
        title="Void payment"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(closedHtml).toBe("");

    const openHtml = renderToStaticMarkup(
      <ConfirmDialog
        open
        title="Void payment"
        description="This action cannot be undone."
        variant="destructive"
        requireReason
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(openHtml).toContain('role="dialog"');
    expect(openHtml).toContain("Void payment");
    expect(openHtml).toContain("This action cannot be undone.");
    expect(openHtml).toContain(en.ui.confirmDialog.reasonLabel);
    expect(openHtml).toContain("required");
  });
});

describe("DataTable", () => {
  it("renders rows, sortable headers, search, filters, and pagination footer", () => {
    const html = renderToStaticMarkup(
      <DataTable
        columns={COLUMNS}
        rows={[
          {
            id: "1",
            fullName: "Abebe Bikila",
            balance: "1500.00",
            status: "active",
          },
        ]}
        getRowKey={(row) => row.id}
        sortBy="fullName"
        sortOrder="asc"
        onSortChange={vi.fn()}
        searchValue=""
        onSearchChange={vi.fn()}
        filters={<button type="button">Filter: Active</button>}
        pagination={{ page: 1, limit: 20, total: 42, totalPages: 3 }}
        onPageChange={vi.fn()}
        onLimitChange={vi.fn()}
      />,
    );

    expect(html).toContain("Abebe Bikila");
    expect(html).toContain("1,500.00 ETB");
    expect(html).toContain(en.ui.statuses.active);
    expect(html).toContain('aria-sort="ascending"');
    expect(html).toContain("Filter: Active");
    expect(html).toContain("1–20");
    expect(html).toContain("42");
  });

  it("renders loading, empty, and error states cleanly", () => {
    const loadingHtml = renderToStaticMarkup(
      <DataTable
        columns={COLUMNS}
        rows={[]}
        getRowKey={(row) => row.id}
        isLoading
      />,
    );
    expect(loadingHtml).toContain('aria-busy="true"');

    const emptyHtml = renderToStaticMarkup(
      <DataTable
        columns={COLUMNS}
        rows={[]}
        getRowKey={(row) => row.id}
        emptyTitle="No matching members"
      />,
    );
    expect(emptyHtml).toContain("No matching members");

    const errorHtml = renderToStaticMarkup(
      <DataTable
        columns={COLUMNS}
        rows={[]}
        getRowKey={(row) => row.id}
        errorMessage="Failed to fetch members"
        onRetry={vi.fn()}
      />,
    );
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain("Failed to fetch members");
    expect(errorHtml).toContain(en.ui.common.retry);
  });
});
