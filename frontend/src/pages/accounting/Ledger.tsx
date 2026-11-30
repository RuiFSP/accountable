import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { accountingApi, PAGE_SIZE, type MonthRow } from "../../api/accounting";
import type { JournalEntry } from "../../api/accounting";
import { accountName } from "../../lib/accounts";
import { AXIS_TICK, TOOLTIP_STYLE, ledgerRows } from "../../lib/charts";
import { formatDate } from "../../lib/dates";
import { formatUsdCompact, formatUsdWithCents } from "../../lib/money";

interface LedgerTooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: Array<{ value?: number | string }>;
}

/** The dashboard's own tooltip, on the tokens and announced like the rest. */
function LedgerTooltip({ active, label, payload }: LedgerTooltipProps) {
  if (!active || !payload?.length) {
    return null;
  }
  return (
    <div
      className="recharts-default-tooltip"
      role="status"
      aria-live="assertive"
      style={TOOLTIP_STYLE}
    >
      <p className="recharts-tooltip-label">{label}</p>
      <p>
        Balance:{" "}
        <span className="num">
          {formatUsdWithCents(Number(payload[0].value))}
        </span>
      </p>
    </div>
  );
}

/** The account's balance at each of the last twelve month ends, drawn the
 * way the dashboard's other single-series lines are drawn (decision 30). */
function BalanceChart({ months }: { months: MonthRow[] }) {
  const points = ledgerRows(months);
  return (
    <div className="chart-box">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={points}
          // A category label sits centred on its tick, so half of the last
          // month's label hangs past the plot's right edge: the margin keeps
          // that half inside the SVG instead of cut off by it.
          margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
        >
          <CartesianGrid stroke="var(--color-grid)" vertical={false} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={AXIS_TICK}
            interval={0}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={52}
            tick={AXIS_TICK}
            tickFormatter={(value: number | string) =>
              formatUsdCompact(Number(value))
            }
          />
          <Tooltip content={<LedgerTooltip />} />
          <Line
            type="monotone"
            dataKey="balanceCents"
            name="Balance"
            stroke="var(--color-sea-green)"
            strokeWidth={2.5}
            dot={{ r: 3, fill: "var(--color-sea-green)" }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Every line on the account, oldest first with its running balance, behind
 * Load more — the account's lines only, whatever else the entry carried. */
function LedgerLines({
  account,
  entries,
  hasMore,
  fetching,
  onLoadMore,
}: {
  account: string;
  entries: JournalEntry[];
  hasMore: boolean;
  fetching: boolean;
  onLoadMore: () => void;
}) {
  const lines = entries.flatMap((entry) =>
    entry.lines
      .filter((line) => line.account === account)
      .map((line) => ({ entry, line })),
  );
  if (lines.length === 0) {
    return <p className="muted">No lines yet.</p>;
  }
  return (
    <>
      <table className="mini-table ledger-lines">
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Description</th>
            <th scope="col">Record</th>
            <th scope="col">Debit</th>
            <th scope="col">Credit</th>
            <th scope="col">Balance</th>
          </tr>
        </thead>
        <tbody>
          {lines.map(({ entry, line }, index) => (
            <tr key={`${entry.entry_id}-${index}`}>
              <td>{formatDate(entry.entry_date)}</td>
              <td>{entry.description ?? "—"}</td>
              <td>
                {entry.record_path ? (
                  <Link to={entry.record_path}>{entry.record_label}</Link>
                ) : (
                  "—"
                )}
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
              <td className="num">
                {line.running_balance_cents === null
                  ? "—"
                  : formatUsdWithCents(line.running_balance_cents)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {hasMore ? (
        <button
          type="button"
          className="btn"
          onClick={onLoadMore}
          disabled={fetching}
        >
          {fetching ? "Loading…" : "Load more"}
        </button>
      ) : null}
    </>
  );
}

/**
 * One account's ledger: its balance charted over the last twelve months, and
 * below it every line that touched it, oldest first with the running balance,
 * so the page's last line is that account's balance in the books.
 */
export default function Ledger() {
  const { account = "" } = useParams();
  const name = accountName(account);

  const entriesQuery = useInfiniteQuery({
    queryKey: ["entries", "ledger", account],
    queryFn: ({ pageParam }) =>
      accountingApi.entries({
        account,
        order: "old",
        limit: PAGE_SIZE,
        offset: pageParam,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.has_more ? allPages.length * PAGE_SIZE : undefined,
  });
  const monthsQuery = useQuery({
    queryKey: ["accounting", "months", account],
    queryFn: () => accountingApi.months(account),
  });

  const failure = entriesQuery.error ?? monthsQuery.error;
  if (failure) {
    return (
      <section className="panel">
        <p className="form-error" role="alert">
          {failure instanceof Error
            ? failure.message
            : "Could not load the ledger."}
        </p>
      </section>
    );
  }
  if (name === undefined) {
    // A key the chart doesn't hold: the server's sentence comes back for it,
    // and the key itself is never shown as a heading.
    return (
      <section className="panel">
        <p className="muted">Loading…</p>
      </section>
    );
  }

  const entries =
    entriesQuery.data?.pages.flatMap((page) => page.entries) ?? [];
  const loading = entriesQuery.isLoading || monthsQuery.isLoading;

  return (
    <section className="panel">
      <h2>{name} ledger</h2>
      {loading ? <p className="muted">Loading…</p> : null}
      {loading ? null : (
        <>
          <p className="panel-sub muted">Balance over the last 12 months</p>
          <BalanceChart months={monthsQuery.data?.months ?? []} />
          <LedgerLines
            account={account}
            entries={entries}
            hasMore={entriesQuery.hasNextPage}
            fetching={entriesQuery.isFetchingNextPage}
            onLoadMore={() => void entriesQuery.fetchNextPage()}
          />
        </>
      )}
    </section>
  );
}
