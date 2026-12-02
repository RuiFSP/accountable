import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";

import {
  api,
  type AccountEntry,
  type ProfitAndLossFigures,
} from "../../api/client";
import EntriesDialog, {
  type EntryRow,
  type RowLink,
} from "../../components/EntriesDialog";
import ProfitAndLossChart from "../../components/ProfitAndLossChart";
import ProfitStatement from "../../components/ProfitStatement";
import { profitAndLossRows } from "../../lib/charts";
import {
  PERIOD_KINDS,
  PERIOD_TITLES,
  chartRange,
  entryCents,
  eventLabel,
  figureAccounts,
  figureLabel,
  figureValue,
  isCurrentPeriod,
  nextPeriod,
  periodFromQuery,
  periodOf,
  previousPeriod,
  totalFigureOf,
  totalLabel,
  type Period,
  type PeriodKind,
  type ProfitFigure,
} from "../../lib/pl";

/** What a click opened: the figure, the period its entries are read for, and
 * what those entries add up to. */
interface DrillDown {
  figure: ProfitFigure;
  period: Period;
  total: number;
}

interface ControlsProps {
  period: Period;
  today: Date;
  onKind: (kind: PeriodKind) => void;
  onStep: (direction: -1 | 1) => void;
}

/** The month, quarter and year switch, and the arrows that step back through
 * earlier periods and forward again, stopping at the one holding today. */
function PeriodControls({ period, today, onKind, onStep }: ControlsProps) {
  return (
    <div className="pl-controls">
      <fieldset className="period-switch">
        <legend className="visually-hidden">Period</legend>
        {PERIOD_KINDS.map((kind) => (
          <label key={kind} className="period-option">
            <input
              type="radio"
              name="profit-and-loss-period"
              value={kind}
              checked={period.kind === kind}
              onChange={() => onKind(kind)}
            />
            <span>{PERIOD_TITLES[kind]}</span>
          </label>
        ))}
      </fieldset>
      <div className="pl-steps">
        <button
          type="button"
          className="icon-button"
          aria-label="Previous period"
          onClick={() => onStep(-1)}
        >
          ←
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Next period"
          disabled={isCurrentPeriod(period, today)}
          onClick={() => onStep(1)}
        >
          →
        </button>
      </div>
    </div>
  );
}

/** Where the record behind a line lives: an invoice to its own page, a bill
 * to the Bills tab — the drill-down's links, kept exactly as they were. */
function recordLink(entry: AccountEntry): RowLink {
  if (entry.record_kind === "invoice") {
    return { to: `/money/invoices/${entry.record_id}`, label: "Invoice" };
  }
  if (entry.record_kind === "bill") {
    return { to: "/money/bills", label: "Bill" };
  }
  return { label: entry.record_kind };
}

/** The entries behind one figure for one period as the dialog's rows, each
 * signed the way it moves the figure so the list totals it. */
function drillRows(entries: AccountEntry[], figure: ProfitFigure): EntryRow[] {
  return entries.map((entry) => ({
    key: `${entry.entry_id}-${entry.account}`,
    date: entry.entry_date,
    description: eventLabel(entry.event),
    link: recordLink(entry),
    cents: entryCents(entry, figure),
  }));
}

/**
 * The profit and loss page: the last twelve months as a chart, the statement
 * for a chosen month, quarter or year with its change from the period before
 * it, and the entries behind any figure (accounting decisions 19 to 21).
 *
 * The period lives in the query string — `kind` and the anchor month — so a
 * refresh, the back button and a link from elsewhere all land on the same
 * one, and every range is computed from this page's day and sent as `from`
 * and `to`, so the server's clock never picks it.
 */
export default function ProfitAndLoss() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [drill, setDrill] = useState<DrillDown | null>(null);
  const today = new Date();
  const period = periodFromQuery(
    searchParams.get("kind"),
    searchParams.get("on"),
    today,
  );
  const earlierPeriod = previousPeriod(period);
  const range = chartRange(today);

  const chartQuery = useQuery({
    queryKey: ["profit-and-loss", "chart", range.from, range.to],
    queryFn: () => api.accounting.profitAndLoss(range.from, range.to),
  });
  const statementQuery = useQuery({
    queryKey: ["profit-and-loss", "period", period.kind, period.on],
    queryFn: () => api.accounting.profitAndLoss(period.from, period.to),
  });
  const earlierQuery = useQuery({
    queryKey: [
      "profit-and-loss",
      "period",
      earlierPeriod.kind,
      earlierPeriod.on,
    ],
    queryFn: () =>
      api.accounting.profitAndLoss(earlierPeriod.from, earlierPeriod.to),
  });
  const entriesQuery = useQuery({
    queryKey: ["profit-and-loss", "entries", drill],
    queryFn: () =>
      api.accounting.entriesFor(
        figureAccounts(drill!.figure),
        drill!.period.from,
        drill!.period.to,
      ),
    enabled: drill !== null,
  });

  const chart = chartQuery.data;
  const statement = statementQuery.data;
  const earlier = earlierQuery.data;
  const statementFailed = statementQuery.isError || earlierQuery.isError;

  const openDrill = (
    figure: ProfitFigure,
    at: Period,
    figures: ProfitAndLossFigures,
  ) => {
    const totalFigure = totalFigureOf(figure);
    setDrill({
      figure,
      period: at,
      total: figureValue(totalFigure, figures) ?? 0,
    });
  };

  const chooseKind = (kind: PeriodKind) =>
    setSearchParams({ kind, on: period.on });
  const step = (direction: -1 | 1) => {
    const moved =
      direction < 0 ? previousPeriod(period) : nextPeriod(period, today);
    setSearchParams({ kind: moved.kind, on: moved.on });
  };

  return (
    <div>
      <section className="panel pl-chart-panel">
        <h2>Profit and loss</h2>
        <p className="panel-sub muted">
          Revenue, expenses and profit for the last 12 months
        </p>
        {chartQuery.isError ? (
          <p className="form-error" role="alert">
            Could not load the profit and loss figures.
          </p>
        ) : chart === undefined ? (
          <p className="muted">Loading…</p>
        ) : (
          <ProfitAndLossChart
            rows={profitAndLossRows(chart)}
            onPick={(month, figure) => {
              const row = chart.months.find(
                (candidate) => candidate.month === month,
              );
              if (row) {
                openDrill(figure, periodOf("month", month), row);
              }
            }}
          />
        )}
      </section>

      <section className="panel pl-statement-panel">
        <div className="pl-statement-head">
          <div>
            <h2>Statement for {period.label}</h2>
            <p className="panel-sub muted">
              Every figure from the books, with its change from{" "}
              {earlierPeriod.label}
            </p>
          </div>
          <PeriodControls
            period={period}
            today={today}
            onKind={chooseKind}
            onStep={step}
          />
        </div>
        {statementFailed ? (
          <p className="form-error" role="alert">
            Could not load the statement.
          </p>
        ) : statement === undefined || earlier === undefined ? (
          <p className="muted">Loading…</p>
        ) : (
          <ProfitStatement
            figures={statement.totals}
            earlier={earlier.totals}
            onPick={(figure) => openDrill(figure, period, statement.totals)}
          />
        )}
        <p className="muted pl-cash-note">
          Revenue counts when an invoice is issued and expenses on the bill
          date, so profit is not the same as cash.
        </p>
      </section>

      {drill ? (
        <EntriesDialog
          title={`${figureLabel(drill.figure)} · ${drill.period.label}`}
          totalLabel={totalLabel(drill.figure)}
          rows={drillRows(entriesQuery.data ?? [], drill.figure)}
          total={drill.total}
          loading={entriesQuery.isPending}
          error={entriesQuery.isError}
          onClose={() => setDrill(null)}
        />
      ) : null}
    </div>
  );
}
