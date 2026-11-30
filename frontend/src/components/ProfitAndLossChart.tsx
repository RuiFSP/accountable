import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { BILL_CATEGORIES, CATEGORY_COLORS } from "../lib/bills";
import { AXIS_TICK, TOOLTIP_STYLE, type ProfitAndLossRow } from "../lib/charts";
import { formatUsd, formatUsdCompact } from "../lib/money";
import type { ProfitFigure } from "../lib/pl";

interface Props {
  /** The chart's twelve months, oldest first. */
  rows: ProfitAndLossRow[];
  /** The month and the figure a click opens the entries behind. */
  onPick: (month: string, figure: ProfitFigure) => void;
}

/** What Recharts hands a bar's click: the row the rectangle was drawn from. */
type BarClickEntry = { payload?: ProfitAndLossRow };

interface TooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: Array<{ payload: ProfitAndLossRow }>;
}

/** The month's figures behind the cursor, in the shared tooltip's look and
 * with the announcement every other chart's tooltip makes. */
function ProfitTooltip({ active, label, payload }: TooltipProps) {
  if (!active || !payload?.length) {
    return null;
  }
  const row = payload[0].payload;
  const expenses = BILL_CATEGORIES.reduce(
    (sum, category) => sum + row.categories[category],
    0,
  );
  const figures: [string, number][] = [
    ["Revenue", row.revenueCents],
    ...BILL_CATEGORIES.map(
      (category) => [category, row.categories[category]] as [string, number],
    ),
    ["Total expenses", expenses],
    ["Profit", row.profitCents],
  ];
  return (
    <div
      className="recharts-default-tooltip"
      role="status"
      aria-live="assertive"
      style={TOOLTIP_STYLE}
    >
      <p className="recharts-tooltip-label">{label}</p>
      {figures.map(([name, cents]) => (
        <p key={name}>
          {name}: <span className="num">{formatUsd(cents)}</span>
        </p>
      ))}
    </div>
  );
}

/**
 * The profit and loss chart: revenue as one bar each month, the expenses
 * beside it stacked by category in each category's color, and a bold profit
 * line over them (accounting decision 19, look-and-feel decision 31). Every
 * mark is a token, and every mark opens the entries behind its figure.
 */
export default function ProfitAndLossChart({ rows, onPick }: Props) {
  const pickFromBar =
    (figure: ProfitFigure) =>
    (entry: BarClickEntry): void => {
      if (entry.payload) {
        onPick(entry.payload.month, figure);
      }
    };

  // The line's own points carry the click, the way the cash flow chart's
  // forecast dots do: Recharts gives a line no handler of its own.
  const profitDot = (props: {
    cx?: number;
    cy?: number;
    payload?: ProfitAndLossRow;
  }) => {
    const row = props.payload;
    if (!row || props.cx === undefined || props.cy === undefined) {
      return null;
    }
    const pick = () => onPick(row.month, "profit");
    return (
      <circle
        className="pl-profit-dot"
        cx={props.cx}
        cy={props.cy}
        r={3}
        fill="var(--color-coral)"
        stroke="var(--color-panel)"
        strokeWidth={1.5}
        role="button"
        tabIndex={0}
        aria-label={`Profit, ${row.label}`}
        onClick={pick}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            pick();
          }
        }}
      />
    );
  };

  return (
    <>
      <div className="chart-box pl-chart-box">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={rows}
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
              tickFormatter={(value: number | string) =>
                formatUsdCompact(Number(value))
              }
            />
            <Tooltip
              content={<ProfitTooltip />}
              cursor={{
                stroke: "var(--color-ink-muted)",
                strokeDasharray: "3 3",
              }}
            />
            {/* Revenue stands in its own stack, the six expense categories
                share one beside it, so the two read side by side. */}
            <Bar
              dataKey="revenueCents"
              name="Revenue"
              stackId="revenue"
              fill="var(--color-sea-green)"
              isAnimationActive={false}
              onClick={pickFromBar("revenue")}
            />
            {BILL_CATEGORIES.map((category) => (
              <Bar
                key={category}
                dataKey={(row: ProfitAndLossRow) => row.categories[category]}
                name={category}
                stackId="expenses"
                fill={CATEGORY_COLORS[category]}
                isAnimationActive={false}
                onClick={pickFromBar(category)}
              />
            ))}
            <Line
              dataKey="profitCents"
              name="Profit"
              stroke="var(--color-coral)"
              strokeWidth={3}
              dot={profitDot}
              activeDot={{
                r: 4,
                strokeWidth: 2,
                stroke: "var(--color-panel)",
                fill: "var(--color-coral)",
              }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="pl-legend">
        <span className="legend-item">
          <span
            className="chip-dot"
            style={{ background: "var(--color-sea-green)" }}
            aria-hidden="true"
          />
          Revenue
        </span>
        <span className="legend-item">
          <span
            className="chip-dot"
            style={{ background: "var(--color-coral)" }}
            aria-hidden="true"
          />
          Profit
        </span>
        {BILL_CATEGORIES.map((category) => (
          <span key={category} className="legend-item">
            <span
              className="chip-dot"
              style={{ background: CATEGORY_COLORS[category] }}
              aria-hidden="true"
            />
            {category}
          </span>
        ))}
      </div>
    </>
  );
}
