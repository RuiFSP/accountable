import { Link } from "react-router-dom";

import Modal from "./Modal";
import { formatDate } from "../lib/dates";
import { formatUsd } from "../lib/money";

/** Where a row's record lives, and what it is called: `to` is left off when
 * the entry has no page to open, and the label stands alone then. */
export interface RowLink {
  to?: string;
  label: string;
}

/** One row of a figure's list: when it happened, what posted it, the record
 * it came from, the account it moves when the list spans accounts — the
 * balance sheet's do — and what it does to the figure. */
export interface EntryRow {
  key: string;
  date: string;
  description: string;
  account?: string;
  link: RowLink;
  cents: number;
}

interface Props {
  /** What opened it: the figure, and the day or period it was read for. */
  title: string;
  /** What the foot of the list calls the figure it totals: "Total Revenue",
   * "Total Cash" — and "Total" over a column's own total. */
  totalLabel: string;
  /** The entries, signed the way the caller signed them, so they add up. */
  rows: EntryRow[];
  /** The figure the list totals, as the page shows it. */
  total: number;
  /** What an empty list says: the period wording by default, passed over as
   * a point-in-time sentence where the dialog is titled by one day. */
  empty?: string;
  loading: boolean;
  error: boolean;
  onClose: () => void;
}

/**
 * The entries behind one figure, shared by the Profit and loss statement and
 * the Balance sheet's columns (accounting decision 27): the rows the caller
 * signed so the list totals the figure it came from, the record behind each
 * one linked out, and the loading, error and empty lines the drill-down has
 * always shown.
 */
export default function EntriesDialog({
  title,
  totalLabel,
  rows,
  total,
  empty = "No entries in this period.",
  loading,
  error,
  onClose,
}: Props) {
  return (
    <Modal title={title} onClose={onClose}>
      {error ? (
        <p className="form-error" role="alert">
          Could not load the entries.
        </p>
      ) : loading ? (
        <p className="muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <>
          <ul className="link-list pl-entries">
            {rows.map((row) => (
              <li key={row.key}>
                <span className="muted">{formatDate(row.date)}</span>
                <span>{row.description}</span>
                {row.account ? <span>{row.account}</span> : null}
                <span>
                  {row.link.to ? (
                    <Link to={row.link.to}>{row.link.label}</Link>
                  ) : (
                    row.link.label
                  )}
                </span>
                <span className="num">{formatUsd(row.cents)}</span>
              </li>
            ))}
          </ul>
          <p className="pl-entries-total">
            {totalLabel} <span className="num">{formatUsd(total)}</span>
          </p>
        </>
      )}
    </Modal>
  );
}
