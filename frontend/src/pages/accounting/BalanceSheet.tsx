import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";

import { accountingApi, type BalanceSheetPayload } from "../../api/accounting";
import { api, type AccountEntry } from "../../api/client";
import BalanceSheetBars from "../../components/BalanceSheetBars";
import EntriesDialog, {
  type EntryRow,
  type RowLink,
} from "../../components/EntriesDialog";
import { accountName } from "../../lib/accounts";
import {
  BALANCE_COLORS,
  COLUMN_HEADINGS,
  LEFT_FIGURES,
  RIGHT_FIGURES,
  balanceStops,
  entryCents,
  figureAccounts,
  figureLabel,
  stopIndexOf,
  type BalanceTarget,
} from "../../lib/balance";
import { formatDate } from "../../lib/dates";
import { formatUsd } from "../../lib/money";
import { eventLabel } from "../../lib/pl";

type Side = "left" | "right";

/** Where the record behind a line lives: an invoice to its own page, a bill
 * to its own page when the reply carries its path and to the Bills tab when
 * it does not, a payment to the invoice it paid and the opening balance to
 * Settings — the path and label the entries read carries with them. */
function rowLink(entry: AccountEntry): RowLink {
  if (entry.record_kind === "invoice") {
    return { to: `/money/invoices/${entry.record_id}`, label: "Invoice" };
  }
  if (entry.record_kind === "bill") {
    return { to: entry.record_path ?? "/money/bills", label: "Bill" };
  }
  const label =
    entry.record_label ??
    (entry.record_kind === "payment" ? "Payment" : "Settings");
  return entry.record_path ? { to: entry.record_path, label } : { label };
}

/** A figure's entries as the dialog's rows, signed so the list totals the
 * figure, with the account named when the list spans more than one. */
function rowsFor(entries: AccountEntry[], target: BalanceTarget): EntryRow[] {
  const spanning = figureAccounts(target).length > 1;
  return entries.map((entry) => ({
    key: `${entry.entry_id}-${entry.account}`,
    date: entry.entry_date,
    description: eventLabel(entry.event),
    account: spanning ? accountName(entry.account) : undefined,
    link: rowLink(entry),
    cents: entryCents(entry, target),
  }));
}

/** What a figure holds on this reply, a column's total among them. */
function valueOf(payload: BalanceSheetPayload, target: BalanceTarget): number {
  if (target === "left_total") {
    return payload.left_total_cents;
  }
  if (target === "right_total") {
    return payload.right_total_cents;
  }
  const row = [...payload.left, ...payload.right].find(
    (candidate) => candidate.account === target,
  );
  return row?.balance_cents ?? 0;
}

/** What a figure is called over its list: a column's total is named by the
 * column it belongs to. */
function nameOf(target: BalanceTarget): string {
  if (target === "left_total") {
    return COLUMN_HEADINGS.left;
  }
  if (target === "right_total") {
    return COLUMN_HEADINGS.right;
  }
  return figureLabel(target);
}

/** What the foot of a figure's list calls the figure it totals. */
function totalOf(target: BalanceTarget): string {
  return target === "left_total" || target === "right_total"
    ? "Total"
    : `Total ${figureLabel(target)}`;
}

/** One column: its figures named beside their colors, each opening its own
 * list of entries, and the column's total at the foot. */
function Column({
  side,
  payload,
  onPick,
}: {
  side: Side;
  payload: BalanceSheetPayload;
  onPick: (target: BalanceTarget) => void;
}) {
  const figures = side === "left" ? LEFT_FIGURES : RIGHT_FIGURES;
  const totalTarget: BalanceTarget =
    side === "left" ? "left_total" : "right_total";
  return (
    <section className="balance-column">
      <h3>{COLUMN_HEADINGS[side]}</h3>
      <ul className="balance-figures">
        {figures.map((figure) => (
          <li key={figure}>
            <span
              className="chip-dot"
              style={{ background: BALANCE_COLORS[figure] }}
              aria-hidden="true"
            />
            <span>{figureLabel(figure)}</span>
            <button
              type="button"
              className="num balance-figure"
              aria-label={`${figureLabel(figure)}: ${formatUsd(valueOf(payload, figure))}`}
              onClick={() => onPick(figure)}
            >
              {formatUsd(valueOf(payload, figure))}
            </button>
          </li>
        ))}
      </ul>
      <p className="balance-total">
        <span>Total</span>
        <button
          type="button"
          className="num balance-figure"
          aria-label={`${COLUMN_HEADINGS[side]}: ${formatUsd(valueOf(payload, totalTarget))}`}
          onClick={() => onPick(totalTarget)}
        >
          {formatUsd(valueOf(payload, totalTarget))}
        </button>
      </p>
    </section>
  );
}

/**
 * The Balance sheet page: what the business owns against what it owes on one
 * day, two columns with their totals and the two bars above them, and a
 * slider over the last twelve month ends (accounting decisions 25 to 27).
 *
 * The day lives in the query string and is read from the location on every
 * render: a stop's own day is used as it is, and anything else — malformed,
 * before the window, between two stops or after today — reads as today, so
 * the handle, the figures and the date always name the same day. The slider
 * pushes, so back returns (AGENTS, URL state). The page reads only.
 */
export default function BalanceSheet() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [target, setTarget] = useState<BalanceTarget | null>(null);

  const stops = balanceStops();
  const index = stopIndexOf(searchParams.get("day") ?? "", stops);
  const requested = index >= 0 ? stops[index] : stops[stops.length - 1];

  const query = useQuery({
    queryKey: ["balance-sheet", requested],
    queryFn: () => accountingApi.balanceSheet(requested),
  });
  const payload = query.data;
  // The reply's day is the day the figures were read for, and the page shows
  // that one — a day later than this clock's is read as today on the server
  // (accounting decision 26).
  const day = payload?.day ?? requested;

  const entriesQuery = useQuery({
    queryKey: ["balance-sheet", "entries", target, day],
    queryFn: () => api.accounting.entriesFor(figureAccounts(target!), "", day),
    enabled: target !== null,
  });

  const pick = (next: BalanceTarget) => setTarget(next);

  return (
    <section className="panel">
      <div className="pl-statement-head">
        <div>
          <h2>Balance sheet</h2>
          <p className="panel-sub muted">
            What the business owns and what it owes, read from the books' own
            lines
          </p>
        </div>
        <div className="balance-slider">
          <label htmlFor="balance-day">
            Balance as at{" "}
            <span className="balance-slider-day">{formatDate(day)}</span>
          </label>
          <input
            id="balance-day"
            type="range"
            min={0}
            max={stops.length - 1}
            step={1}
            value={index >= 0 ? index : stops.length - 1}
            aria-valuetext={formatDate(day)}
            onChange={(event) => {
              const next = stops[Number(event.target.value)];
              if (next && next !== requested) {
                const params = new URLSearchParams(searchParams);
                params.set("day", next);
                setSearchParams(params);
              }
            }}
          />
        </div>
      </div>

      {query.isError ? (
        <p className="form-error" role="alert">
          Could not load the balance sheet.
        </p>
      ) : payload === undefined ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <BalanceSheetBars reply={payload} />
          <div className="balance-columns">
            <Column side="left" payload={payload} onPick={pick} />
            <Column side="right" payload={payload} onPick={pick} />
          </div>
          <p className="balance-status">
            {payload.difference_cents === 0 ? (
              <>
                Both sides balance at{" "}
                <span className="num">
                  {formatUsd(payload.left_total_cents)}
                </span>
                .
              </>
            ) : (
              <>
                The two sides differ by{" "}
                <span className="num">
                  {formatUsd(Math.abs(payload.difference_cents))}
                </span>
                .
              </>
            )}
          </p>
        </>
      )}

      {target !== null && payload ? (
        <EntriesDialog
          title={`${nameOf(target)} · ${formatDate(day)}`}
          totalLabel={totalOf(target)}
          rows={rowsFor(entriesQuery.data ?? [], target)}
          total={valueOf(payload, target)}
          empty="No entries on this day."
          loading={entriesQuery.isPending}
          error={entriesQuery.isError}
          onClose={() => setTarget(null)}
        />
      ) : null}
    </section>
  );
}
