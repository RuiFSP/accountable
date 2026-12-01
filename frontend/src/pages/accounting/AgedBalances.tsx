import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import {
  accountingApi,
  type AgedBalancesPayload,
  type AgedRow,
  type AgedSide,
} from "../../api/accounting";
import AgedBar from "../../components/AgedBar";
import Field from "../../components/Field";
import { formatDate, isoToday } from "../../lib/dates";
import { AGING_COLORS, type AgingBucket } from "../../lib/invoice";
import { formatUsd } from "../../lib/money";

/** The two views, in the order the switch offers them. */
const SIDES: { value: AgedSide; label: string }[] = [
  { value: "customers", label: "Customers" },
  { value: "suppliers", label: "Suppliers" },
];

/** A calendar date written the way the date input writes one. */
function isCalendarDay(value: string): boolean {
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

/**
 * The day the page asks for: one named in the query string when it is a real
 * date no later than today, and today when it is absent, malformed or in the
 * future — so the URL drives the page and never drives it into an error; the
 * field itself shows the reply's day, which is the day the books read
 * (accounting decision 22).
 */
function chosenDay(value: string | null): string {
  const today = isoToday();
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !isCalendarDay(value)) {
    return today;
  }
  return value > today ? today : value;
}

function bucketColor(bucket: string): string {
  return AGING_COLORS[bucket as AgingBucket];
}

/** The five totals across the list, each named beside its own color, so no
 * color is the only name it carries and every part being filled shows
 * without hovering (intent decision). */
function AgedStrip({ payload }: { payload: AgedBalancesPayload }) {
  return (
    <ul className="aged-strip">
      {payload.totals.buckets.map((part) => (
        <li key={part.bucket}>
          <span
            className="chip-dot"
            style={{ background: bucketColor(part.bucket) }}
            aria-hidden="true"
          />
          <span>{part.bucket}</span>
          <span className="num">{formatUsd(part.cents)}</span>
        </li>
      ))}
    </ul>
  );
}

/** The open records behind one organization, in place: number, due date, how
 * late it is, what is still owed, and a link to its own page. */
function AgedDocuments({ row }: { row: AgedRow }) {
  return (
    <tr className="aged-documents">
      <td colSpan={3}>
        <ul className="link-list">
          {row.documents.map((document) => (
            <li key={`${document.kind}-${document.id}`}>
              <Link to={document.path}>{document.number}</Link>
              <span className="muted">
                {document.due_date ? formatDate(document.due_date) : "—"}
              </span>
              <span className="muted">
                {document.days_past_due === null
                  ? "Not yet due"
                  : `${document.days_past_due} days past due`}
              </span>
              <span className="num">{formatUsd(document.balance_cents)}</span>
            </li>
          ))}
        </ul>
      </td>
    </tr>
  );
}

/** The list itself: one row per organization in the reply's order, keyed by
 * the id two organizations sharing a name cannot share, its name a button
 * that opens its documents in place, and the grand total at the foot. */
function AgedTable({
  payload,
  open,
  onToggle,
}: {
  payload: AgedBalancesPayload;
  open: number | null;
  onToggle: (organizationId: number) => void;
}) {
  return (
    <table className="data-table aged-table">
      <thead>
        <tr>
          <th scope="col">Organization</th>
          <th scope="col">Bar</th>
          <th scope="col">Total</th>
        </tr>
      </thead>
      <tbody>
        {payload.rows.map((row) => (
          <Fragment key={row.organization_id}>
            <tr>
              <td>
                <button
                  type="button"
                  className="aged-toggle"
                  aria-expanded={open === row.organization_id}
                  onClick={() => onToggle(row.organization_id)}
                >
                  {row.organization}
                </button>
              </td>
              <td className="aged-bar-cell">
                <AgedBar row={row} />
              </td>
              <td className="num">{formatUsd(row.total_cents)}</td>
            </tr>
            {open === row.organization_id ? <AgedDocuments row={row} /> : null}
          </Fragment>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">Total</th>
          <td />
          <td className="num">{formatUsd(payload.totals.total_cents)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

/**
 * The Aged balances page: what customers owe and what the business owes its
 * suppliers, split into the five buckets by how late each record is, oldest
 * money first (accounting decisions 22 to 24).
 *
 * The side and the day both live in the query string — read from the location
 * rather than seeded once — so refresh, back and a link in from elsewhere all
 * land on the same view, and both writes push (AGENTS, URL state). The page
 * reads only: nothing is posted, changed or deleted from it.
 */
export default function AgedBalances() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [open, setOpen] = useState<number | null>(null);
  const side: AgedSide =
    searchParams.get("side") === "suppliers" ? "suppliers" : "customers";
  const day = chosenDay(searchParams.get("day"));

  const query = useQuery({
    queryKey: ["aged-balances", side, day],
    queryFn: () => accountingApi.agedBalances(side, day),
  });
  const payload = query.data;
  // The date field shows the reply's day once it lands, not the one the
  // reader's clock sent: a day later than the books' own today is read as
  // today on the server (accounting decision 22), so the figures and the
  // field always name the same day. While nothing has landed, the request's.

  const write = (changes: { side?: AgedSide; day?: string }) => {
    const next = new URLSearchParams(searchParams);
    next.set("side", changes.side ?? side);
    next.set("day", changes.day ?? day);
    setSearchParams(next);
  };

  return (
    <section className="panel">
      <div className="pl-statement-head">
        <div>
          <h2>Aged balances</h2>
          <p className="panel-sub muted">
            The balances as they stood, read from the books' own lines
          </p>
        </div>
        <div className="pl-controls">
          <fieldset className="period-switch">
            <legend className="visually-hidden">Side</legend>
            {SIDES.map(({ value, label }) => (
              <label key={value} className="period-option">
                <input
                  type="radio"
                  name="aged-side"
                  value={value}
                  checked={side === value}
                  onChange={() => write({ side: value })}
                />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
          <Field label="As of">
            <input
              type="date"
              value={payload ? payload.day : day}
              max={isoToday()}
              onChange={(event) => write({ day: event.target.value })}
            />
          </Field>
        </div>
      </div>

      {query.isError ? (
        <p className="form-error" role="alert">
          Could not load the aged balances.
        </p>
      ) : payload === undefined ? (
        <p className="muted">Loading…</p>
      ) : payload.rows.length === 0 ? (
        <p className="muted">No money is outstanding on this day.</p>
      ) : (
        <>
          <AgedStrip payload={payload} />
          <AgedTable
            payload={payload}
            open={open}
            onToggle={(organizationId) =>
              setOpen(open === organizationId ? null : organizationId)
            }
          />
        </>
      )}
    </section>
  );
}
