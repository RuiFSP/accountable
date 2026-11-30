/** Chart mapping: dashboard payload → what the charts and funnel render. */

import type { MonthRow } from "../api/accounting";
import type {
  AgingRow,
  BillCategory,
  CashFlow,
  CashFlowForecastMonth,
  DashboardPayload,
  PaymentPoint,
  ProfitAndLossPayload,
  Stage,
} from "../api/client";
import { BILL_CATEGORIES, CATEGORY_COLORS } from "./bills";

/** Recharts' axis labels follow the mode through the ink token. */
export const AXIS_TICK = { fill: "var(--color-ink-muted)", fontSize: 12 };

/** Recharts' default tooltip is a white box; both modes take it from tokens. */
export const TOOLTIP_STYLE = {
  backgroundColor: "var(--color-panel)",
  border: "1px solid var(--color-tooltip-border)",
  color: "var(--color-ink)",
};

/** Axis label for a "YYYY-MM" bucket, e.g. "Dec". */
export function monthLabel(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(year, monthNumber - 1, 1).toLocaleDateString("en-US", {
    month: "short",
  });
}

/** "Dec2025" for the page subtitle. */
export function monthYearLabel(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(year, monthNumber - 1, 1).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
}

/** "Nov 30" for a forecast month end, which shares no label with the buckets. */
export function monthDayLabel(isoDate: string): string {
  const [year, month, day] = isoDate.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export interface RevenuePoint {
  label: string;
  revenueCents: number;
  deals: number;
}

/** The12 monthly buckets the line and bar charts plot, oldest first. */
export function chartMonths(won: DashboardPayload["won"]): RevenuePoint[] {
  return won.months.map((month) => ({
    label: monthLabel(month.month),
    revenueCents: month.revenue_cents,
    deals: month.deals,
  }));
}

export interface FunnelBar {
  stage: Stage;
  count: number;
  valueCents: number;
  /**0…1 share of the widest open stage, for bar widths. */
  share: number;
}

/** Funnel payload → stage rows sized against the widest open stage. */
export function funnelBars(funnel: DashboardPayload["funnel"]): FunnelBar[] {
  const widest = Math.max(1, ...funnel.stages.map((row) => row.value_cents));
  return funnel.stages.map((row) => ({
    stage: row.stage,
    count: row.count,
    valueCents: row.value_cents,
    share: row.value_cents / widest,
  }));
}

/** Payments received per month, plotted with the same labels as the rest. */
export function paymentMonths(
  money: DashboardPayload["money"],
): PaymentPoint[] {
  return money.payments.map((bucket) => ({
    label: monthLabel(bucket.month),
    cents: bucket.cents,
  }));
}

/** The aging buckets with a 0…1 share of the largest, for bar widths. */
export function agingRows(
  money: DashboardPayload["money"],
): (AgingRow & { share: number })[] {
  const largest = Math.max(1, ...money.aging.map((row) => row.cents));
  return money.aging.map((row) => ({ ...row, share: row.cents / largest }));
}

export interface SpendingSegment {
  category: BillCategory;
  cents: number;
  color: string;
  /**0…1 share of the tallest month's total, for stacked heights. */
  share: number;
}

export interface SpendingBar {
  month: string;
  label: string;
  totalCents: number;
  segments: SpendingSegment[];
}

/** Spending payload → one stacked bar per month, split by category. */
export function spendingBars(
  spending: DashboardPayload["payables"]["spending"],
): SpendingBar[] {
  const totals = spending.map((row) =>
    BILL_CATEGORIES.reduce(
      (sum, category) => sum + row.categories[category],
      0,
    ),
  );
  const tallest = Math.max(1, ...totals);
  return spending.map((row, index) => ({
    month: row.month,
    label: monthLabel(row.month),
    totalCents: totals[index],
    segments: BILL_CATEGORIES.map((category) => ({
      category,
      cents: row.categories[category],
      color: CATEGORY_COLORS[category],
      share: row.categories[category] / tallest,
    })),
  }));
}

export interface LedgerPoint {
  label: string;
  balanceCents: number;
}

/** The ledger's chart points: each of the twelve month ends' balance, the
 * same labels the dashboard's charts plot, oldest first. */
export function ledgerRows(months: MonthRow[]): LedgerPoint[] {
  return months.map((month) => ({
    label: monthLabel(month.month),
    balanceCents: month.balance_cents,
  }));
}

export interface ProfitAndLossRow {
  month: string;
  label: string;
  revenueCents: number;
  /** The six expense categories in cents, keyed the way a bill stores them. */
  categories: Record<BillCategory, number>;
  profitCents: number;
}

/**
 * The profit and loss payload → the chart's rows: the months in order with
 * their labels, their revenue, all six categories and their profit as cents.
 * Every month of the range is kept, so one with nothing in it still holds
 * its place on the axis.
 */
export function profitAndLossRows(
  payload: ProfitAndLossPayload,
): ProfitAndLossRow[] {
  return payload.months.map((row) => ({
    month: row.month,
    label: monthLabel(row.month),
    revenueCents: row.revenue_cents,
    categories: { ...row.expenses },
    profitCents: row.profit_cents,
  }));
}

/** One point the cash flow chart draws: a history month or a forecast end. */
export interface CashFlowPoint {
  label: string;
  moneyInCents: number | null;
  moneyOutCents: number | null;
  balanceCents: number | null;
  /** Where the dashed forecast runs: today's balance on the last history
   * month, then each forecast month end's balance. Null where none is drawn. */
  forecastCents: number | null;
  /** The forecast month behind this point — the lists a click opens — and
   * null on every history month, so a past month opens nothing. */
  forecast: CashFlowForecastMonth | null;
}

/**
 * The cash flow payload → the chart's points in order: the 12 months of
 * history with their bars and balance, then one point per forecast month end
 * labelled with the day it falls on. The dashed forecast starts at today's
 * balance on the last history month and is absent when there is no pair.
 */
export function cashFlowRows(payload: CashFlow): CashFlowPoint[] {
  const history: CashFlowPoint[] = payload.months.map((month) => ({
    label: monthLabel(month.month),
    moneyInCents: month.money_in_cents,
    moneyOutCents: month.money_out_cents,
    balanceCents: month.balance_cents,
    forecastCents: null,
    forecast: null,
  }));
  if (payload.today_cents === null || payload.forecast.length === 0) {
    return history;
  }
  const anchor = history[history.length - 1];
  const forecastRows: CashFlowPoint[] = payload.forecast.map((month) => ({
    label: monthDayLabel(month.end_date),
    moneyInCents: null,
    moneyOutCents: null,
    balanceCents: null,
    forecastCents: month.balance_cents,
    forecast: month,
  }));
  if (!anchor) {
    return forecastRows;
  }
  return [
    ...history.slice(0, -1),
    { ...anchor, forecastCents: payload.today_cents },
    ...forecastRows,
  ];
}
