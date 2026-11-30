import { type ColumnDef } from "@tanstack/react-table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import {
  api,
  type Bill,
  type BillInput,
  type BillStatus,
} from "../../api/client";
import ConfirmDialog from "../../components/ConfirmDialog";
import DataTable from "../../components/DataTable";
import StatusBadge from "../../components/StatusBadge";
import { CATEGORY_COLORS, STATUS_TONES, billStatus } from "../../lib/bills";
import { formatDate, isoToday } from "../../lib/dates";
import { formatUsd } from "../../lib/money";
import { capitalize } from "../../lib/text";
import BillForm from "./BillForm";

const STATUS_FILTER: { value: BillStatus; label: string }[] = [
  { value: "unpaid", label: "Unpaid" },
  { value: "overdue", label: "Overdue" },
  { value: "paid", label: "Paid" },
];

export default function BillsTab() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // The status view lives in the query string, so refresh, back from a bill's
  // page and a link in all find it again (AGENTS, URL state).
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get("status") ?? "";
  const billsQuery = useQuery({
    queryKey: ["bills"],
    queryFn: () => api.bills.list(),
  });
  const { data: organizations = [] } = useQuery({
    queryKey: ["organizations"],
    queryFn: api.organizations.list,
  });

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Bill | null>(null);
  const [deleting, setDeleting] = useState<Bill | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const bills = billsQuery.data ?? [];

  const columns: ColumnDef<Bill>[] = [
    { accessorKey: "organization_name", header: "Supplier" },
    {
      accessorKey: "bill_number",
      header: "Bill number",
      cell: (info) => (
        <Link to={`/money/bills/${info.row.original.id}`}>
          {info.getValue<string>()}
        </Link>
      ),
    },
    {
      accessorKey: "bill_date",
      header: "Bill date",
      cell: (info) => formatDate(info.getValue() as string),
    },
    {
      accessorKey: "due_date",
      header: "Due date",
      cell: (info) => formatDate(info.getValue() as string),
    },
    {
      accessorKey: "category",
      header: "Category",
      cell: (info) => {
        const category = info.getValue() as Bill["category"];
        return (
          <span>
            <span
              className="category-dot"
              style={{ background: CATEGORY_COLORS[category] }}
              aria-hidden="true"
            />
            {category}
          </span>
        );
      },
    },
    {
      accessorKey: "total_cents",
      header: "Total",
      cell: (info) => (
        <span className="num">{formatUsd(info.getValue() as number)}</span>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: (info) => {
        const status = info.getValue() as BillStatus;
        return (
          <StatusBadge tone={STATUS_TONES[status]}>
            {capitalize(status)}
          </StatusBadge>
        );
      },
    },
    {
      accessorKey: "paid_date",
      header: "Paid",
      cell: (info) =>
        info.getValue() ? formatDate(info.getValue() as string) : "—",
    },
  ];

  const refreshBills = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["bills"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      // Marking paid or unpaid, editing and deleting all move the books, so
      // the Accounting panels settle on what the server stored too.
      queryClient.invalidateQueries({ queryKey: ["entries"] }),
    ]);

  const handleCreate = async (payload: BillInput) => {
    await api.bills.create(payload);
    await refreshBills();
    setAdding(false);
  };

  const handleUpdate = async (payload: BillInput) => {
    if (!editing) {
      return;
    }
    await api.bills.update(editing.id, payload);
    await refreshBills();
    setEditing(null);
  };

  const handleDelete = async () => {
    if (!deleting) {
      return;
    }
    try {
      await api.bills.remove(deleting.id);
      await refreshBills();
      setDeleting(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "Could not delete the bill.",
      );
    }
  };

  // The row flips at once; a failed call puts it back and says why.
  const updateRow = (id: number, patch: Partial<Bill>) => {
    queryClient.setQueryData<Bill[]>(["bills"], (rows) =>
      rows?.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  };

  // Both actions flip the row at once and a failed call puts it back and says
  // why; a successful one re-reads the list so the row, the organization's
  // panel and the dashboard settle on what the server stored.
  const handleMarkPaid = async (bill: Bill) => {
    setActionError(null);
    // The server would stamp its own today, which the deployed copy reads as
    // UTC, so send the day the click happened on — the row and the stored
    // paid_date then agree wherever the two clocks sit.
    const day = isoToday();
    updateRow(bill.id, {
      paid_date: day,
      status: billStatus({ ...bill, paid_date: day }),
    });
    try {
      await api.bills.markPaid(bill.id, day);
      await refreshBills();
    } catch (err) {
      updateRow(bill.id, { paid_date: bill.paid_date, status: bill.status });
      setActionError(
        err instanceof Error ? err.message : "Could not mark the bill paid.",
      );
    }
  };

  const handleMarkUnpaid = async (bill: Bill) => {
    setActionError(null);
    updateRow(bill.id, {
      paid_date: null,
      status: billStatus({ ...bill, paid_date: null }),
    });
    try {
      await api.bills.markUnpaid(bill.id);
      await refreshBills();
    } catch (err) {
      updateRow(bill.id, { paid_date: bill.paid_date, status: bill.status });
      setActionError(
        err instanceof Error ? err.message : "Could not mark the bill unpaid.",
      );
    }
  };

  return (
    <div>
      <div className="panel">
        {billsQuery.isError ? (
          <p className="form-error" role="alert">
            Could not load bills.
          </p>
        ) : billsQuery.isLoading ? (
          <p className="muted">Loading…</p>
        ) : (
          <>
            {actionError ? (
              <p className="form-error" role="alert">
                {actionError}
              </p>
            ) : null}
            <DataTable
              rows={bills}
              columns={columns}
              searchFields={(row) => [row.organization_name, row.bill_number]}
              searchPlaceholder="Search bills"
              addLabel="Add bill"
              emptyMessage="No bills yet."
              filter={{
                columnId: "status",
                label: "Status",
                options: STATUS_FILTER,
              }}
              filterValues={{ status }}
              onFilterChange={(values) => {
                const next = new URLSearchParams(searchParams);
                const chosen = values.status ?? "";
                if (chosen) {
                  next.set("status", chosen);
                } else {
                  next.delete("status");
                }
                setSearchParams(next);
              }}
              onAdd={() => setAdding(true)}
              onOpen={(bill) => navigate(`/money/bills/${bill.id}`)}
              onEdit={setEditing}
              onDelete={(row) => {
                setDeleteError(null);
                setDeleting(row);
              }}
              rowAction={(bill) =>
                bill.status === "paid" ? (
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => void handleMarkUnpaid(bill)}
                  >
                    Mark unpaid
                  </button>
                ) : (
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => void handleMarkPaid(bill)}
                  >
                    Mark paid
                  </button>
                )
              }
            />
          </>
        )}
      </div>

      {adding ? (
        <BillForm
          organizations={organizations}
          onSubmit={handleCreate}
          onCancel={() => setAdding(false)}
        />
      ) : null}
      {editing ? (
        <BillForm
          organizations={organizations}
          bill={editing}
          onSubmit={handleUpdate}
          onCancel={() => setEditing(null)}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title={`Delete bill ${deleting.bill_number}?`}
          message="This cannot be undone."
          groups={[]}
          error={deleteError}
          onConfirm={() => {
            void handleDelete();
          }}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </div>
  );
}
