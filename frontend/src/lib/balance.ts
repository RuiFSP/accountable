/** The balance sheet page's own logic: the twelve stops the slider offers,
 * the six figures' names and colors, how a figure's list is signed, the
 * accounts behind each figure and the two bars' shares (accounting
 * decisions 25 to 27).
 *
 * The day the page reads is always one of these stops, so the handle, the
 * figures and the date above them name the same day (decision 25). */

import type { BalanceFigure, BalanceSheetPayload } from "../api/accounting";
import { ACCOUNT_NAMES } from "./accounts";

/** What the business owns, in the column's own order. */
export const LEFT_FIGURES: readonly BalanceFigure[] = ["cash", "receivable"];

/** What it owes and what belongs to the owner, in the column's own order. */
export const RIGHT_FIGURES: readonly BalanceFigure[] = [
  "payable",
  "tax_payable",
  "owners_equity",
  "profit",
];

/** One color per figure, each a brand token — cool on the left, warm on the
 * right — so no color is ever a raw value (look-and-feel decision 33). */
export const BALANCE_COLORS: Record<BalanceFigure, string> = {
  cash: "var(--color-cerulean)",
  receivable: "var(--color-sea-green)",
  payable: "var(--color-marigold)",
  tax_payable: "var(--color-raspberry)",
  profit: "var(--color-coral)",
  owners_equity: "var(--color-ink-muted)",
};

/** What profit is called on the page: the books are never closed. */
export const PROFIT_LABEL = "Profit to date";

/** What each column is headed, and what each bar names on hover — the same
 * words on both, so the bar above a column is the column's own side. */
export const COLUMN_HEADINGS = {
  left: "What the business owns",
  right: "What it owes and what belongs to the owner",
} as const;

/** Every figure a click can open: the six the columns hold, and each
 * column's own total (accounting decision 27). */
export type BalanceTarget = BalanceFigure | "left_total" | "right_total";

const LEFT_TARGETS: readonly BalanceTarget[] = [...LEFT_FIGURES, "left_total"];

/** What a figure is called beside its color and over its list of entries. */
export function figureLabel(figure: BalanceFigure): string {
  return figure === "profit" ? PROFIT_LABEL : ACCOUNT_NAMES[figure];
}

/** How one figure's list is signed so that it totals the figure: the books'
 * own balance rule — debit less credit on the left, credit less debit on the
 * right and for profit, which is why one mode signs every list (accounting
 * decision 27). */
export type FigureMode = "debit" | "credit";

export function figureMode(target: BalanceTarget): FigureMode {
  return LEFT_TARGETS.includes(target) ? "debit" : "credit";
}

/** What one line does to a figure, signed in the figure's own direction. */
export function entryCents(
  entry: { debit_cents: number | null; credit_cents: number | null },
  target: BalanceTarget,
): number {
  const debits = entry.debit_cents ?? 0;
  const credits = entry.credit_cents ?? 0;
  return figureMode(target) === "debit" ? debits - credits : credits - debits;
}

/** Revenue and the six expense accounts: the seven profit is read from
 * (accounting decision 26). */
const PROFIT_ACCOUNTS: readonly string[] = [
  "revenue",
  "expense_software",
  "expense_contractors",
  "expense_travel",
  "expense_office",
  "expense_marketing",
  "expense_other",
];

/** The accounts a figure's entries sit on: one for an account, profit's
 * seven for profit, and every account on a column's side — profit's seven
 * among them — for that column's total (accounting decision 27). */
export function figureAccounts(target: BalanceTarget): string[] {
  if (target === "profit") {
    return [...PROFIT_ACCOUNTS];
  }
  if (target === "left_total") {
    return [...LEFT_FIGURES];
  }
  if (target === "right_total") {
    return ["payable", "tax_payable", "owners_equity", ...PROFIT_ACCOUNTS];
  }
  return [target];
}

/** One segment of a bar: the figure, what it holds, and its share of the
 * larger of the two totals — the shared scale both bars are drawn to. The
 * share keeps its sign, so a profit below zero draws under the baseline
 * rather than as a positive block (accounting decision 25). */
export interface BalanceSegment {
  figure: BalanceFigure;
  cents: number;
  share: number;
}

export interface BalanceBarSeries {
  left: BalanceSegment[];
  right: BalanceSegment[];
}

/** Both sides' segments, each measured against the one scale, so equal sides
 * stand level and a difference shows as the shorter bar. */
export function barSeries(reply: BalanceSheetPayload): BalanceBarSeries {
  const largest = Math.max(reply.left_total_cents, reply.right_total_cents);
  const scale = largest > 0 ? largest : 1;
  const segment = (row: {
    account: BalanceFigure;
    balance_cents: number;
  }): BalanceSegment => ({
    figure: row.account,
    cents: row.balance_cents,
    share: row.balance_cents / scale,
  });
  return {
    left: reply.left.map(segment),
    right: reply.right.map(segment),
  };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function isoDay(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** The last day of the month, from a one-based month. */
function daysInMonth(year: number, month: number): number {
  // Day zero of the month after this one is this month's last day.
  return new Date(year, month, 0).getDate();
}

/** The day as "YYYY-MM-DD" on the local calendar. */
function isoOf(day: Date): string {
  return isoDay(day.getFullYear(), day.getMonth() + 1, day.getDate());
}

/**
 * The twelve stops the slider offers: the last twelve calendar months'
 * ends, each clamped to today — so today is always the last stop and no stop
 * falls on a day the books have not reached — with a stop that would repeat
 * collapsed to one (accounting decision 25).
 */
export function balanceStops(today: Date = new Date()): string[] {
  const last = isoOf(today);
  const index = today.getFullYear() * 12 + today.getMonth();
  const stops: string[] = [];
  for (let back = 11; back >= 0; back -= 1) {
    const at = index - back;
    const year = Math.floor(at / 12);
    const month = (at % 12) + 1;
    const end = isoDay(year, month, daysInMonth(year, month));
    const stop = end < last ? end : last;
    if (stops[stops.length - 1] !== stop) {
      stops.push(stop);
    }
  }
  return stops;
}

/**
 * Where the day sits among the stops: its own index when it is one of them,
 * and -1 for a day that is malformed, before the window, between two stops
 * or after today — each of which reads as today, the last stop, so the
 * handle, the figures and the date always name the same day
 * (accounting decision 25).
 */
export function stopIndexOf(day: string, stops: readonly string[]): number {
  return stops.indexOf(day);
}
