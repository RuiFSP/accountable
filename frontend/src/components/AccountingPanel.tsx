import { useQueries } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import {
  accountingApi,
  type JournalEntry,
  type RecordKind,
} from "../api/accounting";
import { accountName, ledgerPath } from "../lib/accounts";
import { formatDate } from "../lib/dates";
import { formatUsdWithCents } from "../lib/money";

/** One entry, shown the way an accountant expects: one row per line with the
 * account named, the debit and the credit in their own columns, and the
 * entry's two totals at its foot — equal to the cent. */
function EntryBlock({ entry }: { entry: JournalEntry }) {
  return (
    <article className="entry">
      <div className="entry-head">
        <span className="entry-date">{formatDate(entry.entry_date)}</span>
        <span className="entry-description">{entry.description ?? "—"}</span>
        {entry.reverses_entry_id !== null ? (
          <span className="entry-mark">
            Reversal of entry {entry.reverses_entry_id}
          </span>
        ) : null}
        {entry.reversed_by !== null ? (
          <span className="entry-mark">Reversed</span>
        ) : null}
        {entry.record_path ? (
          <Link className="entry-record" to={entry.record_path}>
            {entry.record_label}
          </Link>
        ) : null}
        {entry.created_by ? (
          <span className="entry-by">{entry.created_by}</span>
        ) : null}
      </div>
      <table className="mini-table entry-lines">
        <thead>
          <tr>
            <th scope="col">Account</th>
            <th scope="col">Debit</th>
            <th scope="col">Credit</th>
          </tr>
        </thead>
        <tbody>
          {entry.lines.map((line, index) => (
            <tr key={`${line.account}-${index}`}>
              <td>
                <Link to={ledgerPath(line.account)}>
                  {accountName(line.account) ?? line.account}
                </Link>
              </td>
              <td className="num">
                {line.debit_cents === null
                  ? "—"
                  : formatUsdWithCents(line.debit_cents)}
              </td>
              <td className="num">
                {line.credit_cents === null
                  ? "—"
                  : formatUsdWithCents(line.credit_cents)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td className="num">
              {formatUsdWithCents(entry.debit_total_cents)}
            </td>
            <td className="num">
              {formatUsdWithCents(entry.credit_total_cents)}
            </td>
          </tr>
        </tfoot>
      </table>
    </article>
  );
}

/** Whole entries in order, or one plain line when there are none. */
export function EntryRows({
  entries,
  empty = "No entries yet.",
}: {
  entries: JournalEntry[];
  empty?: string;
}) {
  if (entries.length === 0) {
    return <p className="muted">{empty}</p>;
  }
  return (
    <div className="entry-list">
      {entries.map((entry) => (
        <EntryBlock key={entry.entry_id} entry={entry} />
      ))}
    </div>
  );
}

/** One source the panel reads: exactly the entries that record made. */
export interface AccountingSource {
  kind: RecordKind;
  id: number;
  /** What these entries were made by, when the panel holds more than one
   * source — the payment beside which they are read. */
  heading?: string;
}

/**
 * The Accounting panel: exactly the entries each source made, read one
 * source at a time and keyed so a write invalidates them together. It only
 * reads — nothing here posts, changes or deletes an entry.
 */
export default function AccountingPanel({
  sources,
}: {
  sources: AccountingSource[];
}) {
  const results = useQueries({
    queries: sources.map((source) => ({
      queryKey: ["entries", source.kind, source.id],
      queryFn: () =>
        accountingApi.entries({
          record_kind: source.kind,
          record_id: source.id,
        }),
    })),
  });

  return (
    <section className="panel">
      <h2>Accounting</h2>
      {sources.map((source, index) => {
        const result = results[index];
        return (
          <div
            className="accounting-source"
            key={`${source.kind}-${source.id}`}
          >
            {source.heading ? (
              <h3 className="panel-sub">{source.heading}</h3>
            ) : null}
            {result?.isLoading ? <p className="muted">Loading…</p> : null}
            {result?.isError ? (
              <p className="form-error" role="alert">
                Could not load entries.
              </p>
            ) : null}
            {result?.data ? <EntryRows entries={result.data.entries} /> : null}
          </div>
        );
      })}
    </section>
  );
}
