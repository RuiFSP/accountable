import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { BalanceFigure, BalanceSheetPayload } from "../api/accounting";
import { TOOLTIP_STYLE } from "../lib/charts";
import {
  BALANCE_COLORS,
  COLUMN_HEADINGS,
  LEFT_FIGURES,
  RIGHT_FIGURES,
  barSeries,
  figureLabel,
} from "../lib/balance";
import { formatUsd } from "../lib/money";

/** Every figure the two bars are made of, the left side first: the order the
 * columns carry them in and the order the segments stack in. */
const FIGURES: readonly BalanceFigure[] = [...LEFT_FIGURES, ...RIGHT_FIGURES];

interface TooltipPart {
  dataKey?: string | number;
  value?: number | string;
}

interface BalanceTooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: TooltipPart[];
}

/** The dashboard's own tooltip: the side, then each of its figures in money,
 * so a color never carries a number on its own (look-and-feel decision 33). */
function BalanceTooltip({ active, label, payload }: BalanceTooltipProps) {
  if (!active || !payload?.length) {
    return null;
  }
  const right = label === "right";
  const figures = right ? RIGHT_FIGURES : LEFT_FIGURES;
  return (
    <div
      className="recharts-default-tooltip"
      role="status"
      aria-live="assertive"
      style={TOOLTIP_STYLE}
    >
      <p className="recharts-tooltip-label">
        {right ? COLUMN_HEADINGS.right : COLUMN_HEADINGS.left}
      </p>
      {figures.map((figure) => {
        const part = payload.find((candidate) => candidate.dataKey === figure);
        return (
          <p key={figure}>
            {figureLabel(figure)}:{" "}
            <span className="num">{formatUsd(Number(part?.value ?? 0))}</span>
          </p>
        );
      })}
    </div>
  );
}

/**
 * The two bars: one for each side of the balance sheet, stacked from the
 * figures in their own colors on one value axis, so equal sides stand the
 * same height and a difference shows as the shorter one — and a profit below
 * zero draws under the baseline in its own color rather than as a positive
 * block (accounting decision 25, look-and-feel decision 33).
 */
export default function BalanceSheetBars({
  reply,
}: {
  reply: BalanceSheetPayload;
}) {
  const series = barSeries(reply);
  const data = (["left", "right"] as const).map((side) => ({
    side,
    ...Object.fromEntries(series[side].map((row) => [row.figure, row.cents])),
  }));
  return (
    <div className="balance-bars">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          // Positives stack up from the zero line and negatives down from
          // it, so a profit below zero draws under the baseline rather than
          // as a positive block over it.
          stackOffset="sign"
          margin={{ top: 8, right: 8, left: 8, bottom: 8 }}
        >
          <XAxis dataKey="side" hide />
          <YAxis hide />
          {/* The hover band wears a token like every other mark, not
              Recharts' own default grey. */}
          <Tooltip
            content={<BalanceTooltip />}
            cursor={{ fill: "var(--color-page)" }}
          />
          {FIGURES.map((figure) => (
            <Bar
              key={figure}
              dataKey={figure}
              stackId="balance"
              isAnimationActive={false}
              fill={BALANCE_COLORS[figure]}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
