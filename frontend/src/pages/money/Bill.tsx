import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";

import { api } from "../../api/client";
import AccountingPanel from "../../components/AccountingPanel";
import RecordAttribution from "../../components/RecordAttribution";
import StatusBadge from "../../components/StatusBadge";
import { CATEGORY_COLORS, STATUS_TONES } from "../../lib/bills";
import { formatDate } from "../../lib/dates";
import { formatUsd } from "../../lib/money";
import { capitalize } from "../../lib/text";

/**
 * One bill: what it owes its supplier, when it is due, who added it, and the
 * entries it made. It only reads — marking paid, editing and deleting stay in
 * the Bills tab (bills decision 7).
 */
export default function BillPage() {
  const { id } = useParams();
  const billId = Number(id);
  const query = useQuery({
    queryKey: ["bill", billId],
    queryFn: () => api.bills.get(billId),
  });
  const bill = query.data;

  if (query.isLoading) {
    return <p className="muted">Loading…</p>;
  }
  if (!bill) {
    return (
      <div>
        <Link className="back-link" to="/money/bills">
          ← Bills
        </Link>
        <p className="form-error" role="alert">
          {query.error instanceof Error
            ? query.error.message
            : "Bill not found"}
        </p>
      </div>
    );
  }

  return (
    <div>
      <Link className="back-link" to="/money/bills">
        ← Bills
      </Link>
      <div className="page-title">
        <h2>{bill.bill_number}</h2>
        <StatusBadge tone={STATUS_TONES[bill.status]}>
          {capitalize(bill.status)}
        </StatusBadge>
      </div>
      <p className="muted">
        <Link to={`/organizations/${bill.organization_id}`}>
          {bill.organization_name}
        </Link>
      </p>

      <section className="panel">
        <dl className="detail-grid">
          <dt>Bill date</dt>
          <dd>{formatDate(bill.bill_date)}</dd>
          <dt>Due date</dt>
          <dd>{formatDate(bill.due_date)}</dd>
          <dt>Category</dt>
          <dd>
            <span
              className="category-dot"
              style={{ background: CATEGORY_COLORS[bill.category] }}
              aria-hidden="true"
            />
            {bill.category}
          </dd>
          <dt>Amount before tax</dt>
          <dd className="num">{formatUsd(bill.amount_cents)}</dd>
          <dt>Tax</dt>
          <dd className="num">{formatUsd(bill.tax_cents)}</dd>
          <dt>Total</dt>
          <dd className="num">{formatUsd(bill.total_cents)}</dd>
          <dt>Paid</dt>
          <dd>{bill.paid_date ? formatDate(bill.paid_date) : "—"}</dd>
          <dt>Notes</dt>
          <dd className="pre-line">{bill.notes ?? "—"}</dd>
          <RecordAttribution
            createdBy={bill.created_by}
            updatedBy={bill.updated_by}
          />
        </dl>
      </section>

      <AccountingPanel sources={[{ kind: "bill", id: bill.id }]} />
    </div>
  );
}
