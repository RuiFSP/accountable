import { useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { CashFlow, LikelyDeal } from "../api/client";
import {
  AXIS_TICK,
  TOOLTIP_STYLE,
  cashFlowRows,
  type CashFlowPoint,
} from "../lib/charts";
import { formatDate } from "../lib/dates";
import { formatUsd, formatUsdCompact } from "../lib/money";
import Modal from "./Modal";

type ChartRow = CashFlowPoint & { bandCents: number | null };

/** The point the cursor sits on: the coral dot ringed with the panel itself,
 * in both modes — Recharts' own default rings it in white (decision 28). */
const CROSSHAIR_DOT = {
  r: 4,
  strokeWidth: 2,
  stroke: "var(--color-panel)",
  fill: "var(--color-coral)",
};

interface TooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: Array<{ payload: ChartRow }>;
}

/** The shared tooltip's look, with only the figures this point actually has. */
function CashFlowTooltip({ active, label, payload }: TooltipProps) {
  if (!active || !payload?.length) {
    return null;
  }
  const row = payload[0].payload;
  const figures: [string, number | null][] = [
    ["Money in", row.moneyInCents],
    ["Money out", row.moneyOutCents],
    ["Balance", row.balanceCents],
    // The forecast reads on the three month ends; its anchor sits on the
    // balance line's own dot, which is already shown.
    ["Forecast", row.forecast ? row.forecastCents : null],
    ["Likely deals", row.bandCents],
  ];
  return (
    <div
      className="recharts-default-tooltip"
      role="status"
      aria-live="assertive"
      style={TOOLTIP_STYLE}
    >
      <p className="recharts-tooltip-label">{label}</p>
      {figures.map(([name, cents]) =>
        cents === null ? null : (
          <p key={name}>
            {name}: <span className="num">{formatUsd(cents)}</span>
          </p>
        ),
      )}
    </div>
  );
}

/** The band's height on each forecast month end: the deals expected up to
 * that end, carried month by month, so the band sits above the forecast. */
function bandByRow(
  cashFlow: CashFlow,
  rows: CashFlowPoint[],
): (number | null)[] {
  let running = 0;
  let previousEnd = "";
  return rows.map((row) => {
    const forecast = row.forecast;
    if (!forecast) {
      return null;
    }
    const arriving = cashFlow.deals.filter(
      (deal) =>
        deal.expected_date > previousEnd &&
        deal.expected_date <= forecast.end_date,
    );
    previousEnd = forecast.end_date;
    running += arriving.reduce((sum, deal) => sum + deal.expected_cents, 0);
    return running;
  });
}

/** The axis's fixed range: the band's stacked top counts whether it shows or
 * not, so flipping the switch never rescales the line under it. */
function yDomain(
  rows: CashFlowPoint[],
  band: (number | null)[],
): [number, number] {
  const values: (number | null)[] = [];
  rows.forEach((row, index) => {
    values.push(
      row.moneyInCents,
      row.moneyOutCents,
      row.balanceCents,
      row.forecastCents,
    );
    const bandCents = band[index];
    if (row.forecastCents !== null && bandCents !== null) {
      values.push(row.forecastCents + bandCents);
    }
  });
  const present = values.filter((value): value is number => value !== null);
  if (present.length === 0) {
    return [0, 1];
  }
  const low = Math.min(0, ...present);
  const high = Math.max(0, ...present);
  return [low < 0 ? low * 1.1 : 0, high > 0 ? high * 1.1 : 1];
}

/** The deals one forecast month adds: the band's own increment for it. */
function dealsInMonth(cashFlow: CashFlow, index: number): LikelyDeal[] {
  const forecast = cashFlow.forecast[index];
  const previous = index > 0 ? cashFlow.forecast[index - 1].end_date : null;
  return cashFlow.deals.filter(
    (deal) =>
      deal.expected_date <= forecast.end_date &&
      (previous === null || deal.expected_date > previous),
  );
}

/** What lands in one forecast month: the invoices, the bills and the deals. */
function ForecastLists({
  cashFlow,
  index,
}: {
  cashFlow: CashFlow;
  index: number;
}) {
  const forecast = cashFlow.forecast[index];
  const deals = dealsInMonth(cashFlow, index);
  if (forecast.invoices.length + forecast.bills.length + deals.length === 0) {
    return <p className="muted">Nothing is expected in this month.</p>;
  }
  return (
    <div className="forecast-lists">
      {forecast.invoices.length > 0 ? (
        <section className="forecast-list">
          <h3>Invoices</h3>
          <ul className="link-list">
            {forecast.invoices.map((invoice) => (
              <li key={invoice.number}>
                <span>{invoice.number}</span>
                <span className="muted">
                  {formatDate(invoice.expected_date)}
                </span>
                <span className="num">{formatUsd(invoice.balance_cents)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {forecast.bills.length > 0 ? (
        <section className="forecast-list">
          <h3>Bills</h3>
          <ul className="link-list">
            {forecast.bills.map((bill) => (
              <li key={`${bill.supplier}-${bill.due_date}-${bill.total_cents}`}>
                <span>{bill.supplier}</span>
                <span className="muted">{formatDate(bill.expected_date)}</span>
                <span className="num">{formatUsd(bill.total_cents)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {deals.length > 0 ? (
        <section className="forecast-list">
          <h3>Likely deals</h3>
          <ul className="link-list">
            {deals.map((deal) => (
              <li key={`${deal.name}-${deal.expected_date}`}>
                <span>{deal.name}</span>
                <span className="muted">{formatDate(deal.expected_date)}</span>
                <span className="num">{formatUsd(deal.expected_cents)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/**
 * The cash flow chart: money in and money out as bars, the cash balance as a
 * line that stops at today, its dashed forecast over the three month ends,
 * and the likely deals as a lighter band behind a switch (dashboard
 * decisions 24 to 26). The figures arrive with the dashboard load; nothing
 * here refetches, so a forecast month opens from the payload already held.
 */
export default function CashFlowChart({ cashFlow }: { cashFlow: CashFlow }) {
  const [showDeals, setShowDeals] = useState(false);
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const rows = cashFlowRows(cashFlow);
  const band = bandByRow(cashFlow, rows);
  const hasForecast =
    cashFlow.today_cents !== null && cashFlow.forecast.length > 0;
  const data: ChartRow[] = rows.map((row, index) => ({
    ...row,
    bandCents: showDeals ? band[index] : null,
  }));
  const openForecast =
    openIndex === null ? null : (cashFlow.forecast[openIndex] ?? null);

  const forecastDot = (props: {
    cx?: number;
    cy?: number;
    payload?: ChartRow;
  }) => {
    const forecast = props.payload?.forecast;
    if (!forecast || props.cx === undefined || props.cy === undefined) {
      return null; // the anchor sits under the balance line's own dot
    }
    const open = () => {
      const index = cashFlow.forecast.indexOf(forecast);
      if (index >= 0) {
        setOpenIndex(index);
      }
    };
    return (
      <circle
        className="forecast-dot"
        cx={props.cx}
        cy={props.cy}
        r={4}
        fill="var(--color-coral)"
        stroke="var(--color-panel)"
        strokeWidth={1.5}
        role="button"
        tabIndex={0}
        aria-label={`Forecast for ${formatDate(forecast.end_date)}`}
        onClick={open}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            open();
          }
        }}
      />
    );
  };

  return (
    <section className="panel cashflow-panel">
      <div className="cashflow-head">
        <div>
          <h2>Cash flow</h2>
          <p className="panel-sub muted">
            Money in and money out each month, the balance at each month end and
            the next three months
          </p>
        </div>
        {hasForecast ? (
          <label className="cashflow-switch">
            <input
              type="checkbox"
              role="switch"
              checked={showDeals}
              onChange={(event) => setShowDeals(event.target.checked)}
            />
            Likely deals
          </label>
        ) : null}
      </div>
      {/* The payload's figures are on the page when it paints, so every
          series draws at once instead of animating on each load. */}
      <div className="chart-box cashflow-box">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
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
              domain={yDomain(rows, band)}
              tickFormatter={(value: number | string) =>
                formatUsdCompact(Number(value))
              }
            />
            {/* The cursor and the hover dot wear tokens like every other
                mark (look-and-feel decision 28), not Recharts' defaults. */}
            <Tooltip
              content={<CashFlowTooltip />}
              cursor={{
                stroke: "var(--color-ink-muted)",
                strokeDasharray: "3 3",
              }}
            />
            <Bar
              dataKey="moneyInCents"
              name="Money in"
              fill="var(--color-sea-green)"
              isAnimationActive={false}
            />
            <Bar
              dataKey="moneyOutCents"
              name="Money out"
              fill="var(--color-marigold)"
              isAnimationActive={false}
            />
            {hasForecast && showDeals ? (
              // The band stacks on the forecast's own values, drawn apart
              // from the line, so the line never moves when the switch flips.
              <Area
                dataKey="forecastCents"
                stackId="forecast"
                stroke="none"
                fill="none"
                isAnimationActive={false}
              />
            ) : null}
            {showDeals ? (
              <Area
                dataKey="bandCents"
                name="Likely deals"
                stackId="forecast"
                stroke="none"
                fill="var(--color-cerulean)"
                fillOpacity={0.35}
                isAnimationActive={false}
              />
            ) : null}
            <Line
              dataKey="balanceCents"
              name="Balance"
              stroke="var(--color-coral)"
              strokeWidth={2.5}
              dot={{ r: 3, fill: "var(--color-coral)" }}
              activeDot={CROSSHAIR_DOT}
              isAnimationActive={false}
            />
            {hasForecast ? (
              <Line
                dataKey="forecastCents"
                name="Forecast"
                stroke="var(--color-coral)"
                strokeWidth={2.5}
                strokeDasharray="6 4"
                dot={forecastDot}
                activeDot={CROSSHAIR_DOT}
                isAnimationActive={false}
              />
            ) : null}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {openForecast ? (
        <Modal
          title={`Forecast for ${formatDate(openForecast.end_date)}`}
          onClose={() => setOpenIndex(null)}
        >
          <ForecastLists cashFlow={cashFlow} index={openIndex ?? 0} />
        </Modal>
      ) : null}
    </section>
  );
}
