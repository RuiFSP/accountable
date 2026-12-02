/** The profit and loss page's period maths: the month, quarter or year an
 * anchor month sits in, the period before it, the change each figure shows,
 * the margin's format and the words behind an entry event.
 *
 * Every period is worked out from the page's own day and sent as `from` and
 * `to`, so the server never picks a range with its clock of its own
 * (accounting decision 20). */

import type {
  AccountEntry,
  BillCategory,
  ProfitAndLossFigures,
} from "../api/client";
import { formatUsd } from "./money";

/** The three periods the switch offers, in the order it shows them. */
export type PeriodKind = "month" | "quarter" | "year";

export const PERIOD_KINDS: PeriodKind[] = ["month", "quarter", "year"];

export interface Period {
  kind: PeriodKind;
  /** The anchor month the period was built from, "YYYY-MM". */
  on: string;
  /** The period's own first and last day, "YYYY-MM-DD". */
  from: string;
  to: string;
  /** "Nov 2026", "Q4 2026" or "2026". */
  label: string;
}

/** How one figure's change is said: a percentage, a money difference or
 * percentage points, with "New" standing in for any of them when there is
 * nothing to compare against (accounting decision 20). */
export type ChangeBasis = "percent" | "money" | "points";

export type Change =
  | { kind: "new" }
  | { kind: "percent"; percent: number }
  | { kind: "money"; cents: number }
  | { kind: "points"; thousandths: number };

const STEP_MONTHS: Record<PeriodKind, number> = {
  month: 1,
  quarter: 3,
  year: 12,
};

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function isoDay(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** A year and a month as an anchor, "YYYY-MM". */
function anchorOf(year: number, month: number): string {
  return `${year}-${pad(month)}`;
}

/** The day's own month as an anchor, "YYYY-MM". */
export function monthKey(day: Date): string {
  return anchorOf(day.getFullYear(), day.getMonth() + 1);
}

function daysInMonth(year: number, month: number): number {
  // Day zero of the month after this one is this month's last day.
  return new Date(year, month, 0).getDate();
}

function monthYearLabel(year: number, month: number): string {
  return new Date(year, month - 1, 1).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
}

/** The month, quarter or year that holds the anchor month: a month is itself,
 * a quarter runs Jan–Mar and so on, and a year is the calendar year. */
export function periodOf(kind: PeriodKind, on: string): Period {
  const [year, month] = on.split("-").map(Number);
  if (kind === "quarter") {
    const first = Math.floor((month - 1) / 3) * 3 + 1;
    const last = first + 2;
    return {
      kind,
      on,
      from: isoDay(year, first, 1),
      to: isoDay(year, last, daysInMonth(year, last)),
      label: `Q${Math.ceil(month / 3)} ${year}`,
    };
  }
  if (kind === "year") {
    return {
      kind,
      on,
      from: isoDay(year, 1, 1),
      to: isoDay(year, 12, 31),
      label: String(year),
    };
  }
  return {
    kind,
    on,
    from: isoDay(year, month, 1),
    to: isoDay(year, month, daysInMonth(year, month)),
    label: monthYearLabel(year, month),
  };
}

/** The period of this kind holding today's month — where the switch opens. */
export function currentPeriod(
  kind: PeriodKind,
  today: Date = new Date(),
): Period {
  return periodOf(kind, monthKey(today));
}

/** The chart's own window: the last twelve calendar months, ending with the
 * one today is in — worked out here so the server's clock never picks it. */
export function chartRange(today: Date = new Date()): {
  from: string;
  to: string;
} {
  const firstIndex = today.getFullYear() * 12 + today.getMonth() - 11;
  const year = Math.floor(firstIndex / 12);
  const month = (firstIndex % 12) + 1;
  const monthEnd = daysInMonth(today.getFullYear(), today.getMonth() + 1);
  return {
    from: isoDay(year, month, 1),
    to: isoDay(today.getFullYear(), today.getMonth() + 1, monthEnd),
  };
}

/** The period one step earlier of the same kind: November against October,
 * Q1 against Q4, 2026 against 2025. */
export function previousPeriod(period: Period): Period {
  return stepBy(period, -STEP_MONTHS[period.kind]);
}

/** The period one step later of the same kind, stopping at the period that
 * holds today so the forward arrow can go no further. */
export function nextPeriod(period: Period, today: Date = new Date()): Period {
  const clamped = clampToCurrent(period, today);
  if (isCurrentPeriod(clamped, today)) {
    return clamped;
  }
  return stepBy(clamped, STEP_MONTHS[clamped.kind]);
}

/** A period after the one holding today read as that one, so a future
 * anchor in the query string and a forward step both stop at today's
 * period rather than stepping further into the future (accounting
 * decision 20). */
function clampToCurrent(period: Period, today: Date): Period {
  const current = currentPeriod(period.kind, today);
  return period.from > current.from ? current : period;
}

/** Whether the period is the one holding today, for stopping the arrow. */
export function isCurrentPeriod(
  period: Period,
  today: Date = new Date(),
): boolean {
  const current = currentPeriod(period.kind, today);
  return period.from === current.from && period.to === current.to;
}

function stepBy(period: Period, months: number): Period {
  const [year, month] = period.on.split("-").map(Number);
  const index = year * 12 + (month - 1) + months;
  return periodOf(
    period.kind,
    anchorOf(Math.floor(index / 12), (index % 12) + 1),
  );
}

function isMonthKey(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** The period the query string names — a known kind with a real anchor
 * month, a future one read as the period holding today — or the current
 * month when the pair is absent or wrong, so a refresh, a back click and a
 * link from elsewhere all land on one period (accounting decision 20). */
export function periodFromQuery(
  kind: string | null,
  on: string | null,
  today: Date = new Date(),
): Period {
  const known = kind !== null && PERIOD_KINDS.some((option) => option === kind);
  if (known && on !== null && isMonthKey(on)) {
    return clampToCurrent(periodOf(kind as PeriodKind, on), today);
  }
  return currentPeriod("month", today);
}

/**
 * What a figure shows against the period before it: "New" whenever the
 * earlier figure is zero or its period held nothing — never a percentage
 * then, so nothing divides by zero — a signed percentage otherwise, a money
 * difference for profit and percentage points for the margin.
 */
export function changeOf(
  current: number | null,
  earlier: number | null,
  basis: ChangeBasis,
): Change {
  if (current === null || earlier === null || earlier === 0) {
    return { kind: "new" };
  }
  if (basis === "money") {
    return { kind: "money", cents: current - earlier };
  }
  if (basis === "points") {
    return { kind: "points", thousandths: current - earlier };
  }
  return { kind: "percent", percent: ((current - earlier) / earlier) * 100 };
}

const marginFormatter = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 2,
});

/** The margin as a percentage: 47,080 thousandths is "47.08%", and a null
 * margin — no revenue to divide by — reads "—". */
export function formatMargin(thousandths: number | null): string {
  if (thousandths === null) {
    return "—";
  }
  return marginFormatter.format(thousandths / 100_000);
}

function signed(value: number, maximumFractionDigits: number): string {
  const text = value.toLocaleString("en-US", { maximumFractionDigits });
  return value < 0 ? text : `+${text}`;
}

/** A change in the words its basis asks for: "+12.5%", "+$500",
 * "+2.345 points", or "New" where there is nothing to compare against. */
export function formatChange(change: Change): string {
  if (change.kind === "new") {
    return "New";
  }
  if (change.kind === "money") {
    const figure = formatUsd(change.cents);
    return change.cents < 0 ? figure : `+${figure}`;
  }
  if (change.kind === "points") {
    const points = change.thousandths / 1000;
    return `${signed(points, 3)} ${Math.abs(points) === 1 ? "point" : "points"}`;
  }
  return `${signed(change.percent, 1)}%`;
}

/** The plain words behind the event that posted an entry, for the list
 * under a figure. */
const EVENT_LABELS: Record<string, string> = {
  issue_invoice: "Invoice issued",
  void_invoice: "Invoice voided",
  record_payment: "Payment recorded",
  delete_payment: "Payment deleted",
  add_bill: "Bill added",
  change_bill: "Bill changed",
  delete_bill: "Bill deleted",
  pay_bill: "Bill marked paid",
  unpay_bill: "Bill marked unpaid",
  opening_balance: "Opening balance",
};

export function eventLabel(event: string): string {
  return EVENT_LABELS[event] ?? event;
}

/** Every figure a click can open: the chart's revenue bar, its expense
 * segments and its profit line, and the statement's own rows. */
export type ProfitFigure =
  "revenue" | BillCategory | "expenses" | "profit" | "margin";

/** The expense account each bill category posts to, the way the books store
 * it — the fixed chart of accounts, named from this side (accounting
 * decision 1). */
const CATEGORY_ACCOUNTS: Record<BillCategory, string> = {
  Software: "expense_software",
  Contractors: "expense_contractors",
  Travel: "expense_travel",
  Office: "expense_office",
  Marketing: "expense_marketing",
  Other: "expense_other",
};

const EXPENSE_KEYS: string[] = Object.values(CATEGORY_ACCOUNTS);

const FIGURE_LABELS: Partial<Record<ProfitFigure, string>> = {
  revenue: "Revenue",
  expenses: "Total expenses",
  profit: "Profit",
  margin: "Profit margin",
};

/** What a figure is called on the statement and over its list of entries. */
export function figureLabel(figure: ProfitFigure): string {
  return FIGURE_LABELS[figure] ?? figure;
}

/** The accounts a figure's entries sit on: one for revenue or a category,
 * the six for total expenses, and those plus revenue for profit — and for
 * the margin, the figures it is computed from (accounting decision 21). */
export function figureAccounts(figure: ProfitFigure): string[] {
  if (figure === "revenue") {
    return ["revenue"];
  }
  if (figure === "expenses") {
    return [...EXPENSE_KEYS];
  }
  if (figure === "profit" || figure === "margin") {
    return ["revenue", ...EXPENSE_KEYS];
  }
  return [CATEGORY_ACCOUNTS[figure]];
}

/**
 * What one line does to a figure, signed so the list adds up to it: a credit
 * grows revenue, a debit grows an expense, and profit takes the credit side
 * of both — an expense's debit counts against it.
 */
export function entryCents(entry: AccountEntry, figure: ProfitFigure): number {
  const credit = (entry.credit_cents ?? 0) - (entry.debit_cents ?? 0);
  const growsWithDebits =
    figure !== "revenue" && figure !== "profit" && figure !== "margin";
  return growsWithDebits ? -credit : credit;
}

/** What a figure holds in a period: the margin in thousandths of a percent,
 * everything else in cents. */
export function figureValue(
  figure: ProfitFigure,
  figures: ProfitAndLossFigures,
): number | null {
  if (figure === "revenue") return figures.revenue_cents;
  if (figure === "expenses") return figures.expenses_cents;
  if (figure === "profit") return figures.profit_cents;
  if (figure === "margin") return figures.margin_thousandths;
  return figures.expenses[figure];
}

/** The figure a list of entries adds up to: every figure but the margin,
 * whose entries are the profit's (accounting decision 21). */
export function totalFigureOf(figure: ProfitFigure): ProfitFigure {
  return figure === "margin" ? "profit" : figure;
}

/** What the foot of a figure's list calls the figure it totals: "Total
 * Revenue", "Total Profit" — and never "Total Total expenses", since that
 * figure's name already says it is the total. */
export function totalLabel(figure: ProfitFigure): string {
  const label = figureLabel(totalFigureOf(figure));
  return label.startsWith("Total ") ? label : `Total ${label}`;
}

/** What each segment of the period switch is called. */
export const PERIOD_TITLES: Record<PeriodKind, string> = {
  month: "Month",
  quarter: "Quarter",
  year: "Year",
};
