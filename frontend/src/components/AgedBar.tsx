import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { AgedRow } from "../api/accounting";
import { AGING_BUCKETS, AGING_COLORS } from "../lib/invoice";
import { TOOLTIP_STYLE } from "../lib/charts";
import { formatUsd } from "../lib/money";

interface TooltipPart {
  dataKey?: string | number;
  value?: number | string;
}

interface AgedBarTooltipProps {
  active?: boolean;
  payload?: TooltipPart[];
}

/** The dashboard's own tooltip: the bucket, then that bucket's figure in
 * money, all five of them — so a color never carries a number on its own. */
function AgedBarTooltip({ active, payload }: AgedBarTooltipProps) {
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
      {AGING_BUCKETS.map((bucket) => {
        const part = payload.find((candidate) => candidate.dataKey === bucket);
        return (
          <p key={bucket}>
            {bucket}:{" "}
            <span className="num">{formatUsd(Number(part?.value ?? 0))}</span>
          </p>
        );
      })}
    </div>
  );
}

/**
 * One organization's bar: its own five buckets stacked across the cell, sized
 * against its own total rather than the largest organization — the Total column
 * already carries magnitude, and the list is sorted by age, not size
 * (accounting decision 24).
 */
export default function AgedBar({ row }: { row: AgedRow }) {
  const data = [
    {
      label: row.organization,
      ...Object.fromEntries(
        row.buckets.map((part) => [part.bucket, part.cents]),
      ),
    },
  ];
  return (
    <div className="aged-bar">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 0, right: 0, left: 0, bottom: 0 }}
        >
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="label" hide />
          {/* The hover band wears a token like every other mark, not
              Recharts' own default grey, which is a bright block in dark
              mode. */}
          <Tooltip
            content={<AgedBarTooltip />}
            cursor={{ fill: "var(--color-page)" }}
          />
          {AGING_BUCKETS.map((bucket) => (
            <Bar
              key={bucket}
              dataKey={bucket}
              stackId="aged"
              isAnimationActive={false}
              fill={AGING_COLORS[bucket]}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
