/** The balance sheet page's own logic: the twelve stops, the six figures'
 * names and colors, how a list is signed, the accounts behind each figure
 * and the two bars' shares (accounting decisions 25 to 27). */

import { describe, expect, it } from "vitest";

import type { BalanceSheetPayload } from "../api/accounting";
import {
  BALANCE_COLORS,
  LEFT_FIGURES,
  PROFIT_LABEL,
  RIGHT_FIGURES,
  balanceStops,
  barSeries,
  entryCents,
  figureAccounts,
  figureLabel,
  figureMode,
  stopIndexOf,
  type BalanceTarget,
} from "./balance";

describe("the stops the slider offers", () => {
  it("is the last twelve month ends, each clamped to today", () => {
    // December 15, 2026: January's end through November's, then today.
    expect(balanceStops(new Date(2026, 11, 15))).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
      "2026-05-31",
      "2026-06-30",
      "2026-07-31",
      "2026-08-31",
      "2026-09-30",
      "2026-10-31",
      "2026-11-30",
      "2026-12-15",
    ]);
  });

  it("keeps twelve ascending stops through a year boundary and a leap day", () => {
    // January 5, 2027: February 2026 back through January 2027's own end.
    const january = balanceStops(new Date(2027, 0, 5));
    expect(january).toHaveLength(12);
    expect(january[0]).toBe("2026-02-28");
    expect(january[january.length - 1]).toBe("2027-01-05");
    expect(new Set(january).size).toBe(12);
    expect([...january].sort()).toEqual(january);

    // A leap day that is also a month's end is the stop itself, once.
    const leap = balanceStops(new Date(2028, 1, 29));
    expect(leap).toHaveLength(12);
    expect(new Set(leap).size).toBe(12);
    expect(leap[leap.length - 1]).toBe("2028-02-29");
    expect(leap[leap.length - 2]).toBe("2028-01-31");
  });

  it("never stops on a day the books have not reached", () => {
    for (const day of [5, 15, 28, 31]) {
      const stops = balanceStops(new Date(2027, 6, day));
      expect(stops).toHaveLength(12);
      expect(stops[stops.length - 1]).toBe(
        `2027-07-${String(day).padStart(2, "0")}`,
      );
      expect(stops.every((stop) => stop <= stops[stops.length - 1])).toBe(true);
      expect(new Set(stops).size).toBe(12);
    }
  });
});

describe("reading a day from the query string", () => {
  const stops = balanceStops(new Date(2026, 11, 15));

  it("takes a stop's own day by its index", () => {
    expect(stopIndexOf("2026-01-31", stops)).toBe(0);
    expect(stopIndexOf("2026-03-31", stops)).toBe(2);
    expect(stopIndexOf("2026-12-15", stops)).toBe(11);
  });

  it("reads any other day as no stop at all, so it falls back to today", () => {
    // Malformed, between two stops, before the window and after today.
    expect(stopIndexOf("not-a-day", stops)).toBe(-1);
    expect(stopIndexOf("2026-04-15", stops)).toBe(-1);
    expect(stopIndexOf("2025-12-31", stops)).toBe(-1);
    expect(stopIndexOf("2026-12-16", stops)).toBe(-1);
  });
});

describe("the six figures", () => {
  it("names each with a brand token and no raw color", () => {
    expect(Object.keys(BALANCE_COLORS).sort()).toEqual(
      [
        "cash",
        "owners_equity",
        "payable",
        "profit",
        "receivable",
        "tax_payable",
      ].sort(),
    );
    expect(BALANCE_COLORS).toEqual({
      cash: "var(--color-cerulean)",
      receivable: "var(--color-sea-green)",
      payable: "var(--color-marigold)",
      tax_payable: "var(--color-raspberry)",
      profit: "var(--color-coral)",
      owners_equity: "var(--color-ink-muted)",
    });
    for (const value of Object.values(BALANCE_COLORS)) {
      expect(value).toMatch(/^var\(--color-[\w-]+\)$/);
    }
    expect(LEFT_FIGURES).toEqual(["cash", "receivable"]);
    expect(RIGHT_FIGURES).toEqual([
      "payable",
      "tax_payable",
      "owners_equity",
      "profit",
    ]);
    expect(PROFIT_LABEL).toBe("Profit to date");
    expect(figureLabel("profit")).toBe(PROFIT_LABEL);
    expect(figureLabel("owners_equity")).toBe("Owner's equity");
    expect(figureLabel("tax_payable")).toBe("Tax payable");
  });
});

/** The books' own lines behind a small fixture: an overdraft opening pair,
 * an invoice issued and part paid, and a bill added and settled — the same
 * shape `test_balance_sheet.py` posts on the backend. */
const LINES = [
  { account: "cash", debit_cents: null, credit_cents: 50_000 },
  { account: "owners_equity", debit_cents: 50_000, credit_cents: null },
  { account: "receivable", debit_cents: 108_875, credit_cents: null },
  { account: "revenue", debit_cents: null, credit_cents: 100_000 },
  { account: "tax_payable", debit_cents: null, credit_cents: 8_875 },
  { account: "cash", debit_cents: 40_000, credit_cents: null },
  { account: "receivable", debit_cents: null, credit_cents: 40_000 },
  { account: "expense_software", debit_cents: 52_920, credit_cents: null },
  { account: "payable", debit_cents: null, credit_cents: 52_920 },
  { account: "payable", debit_cents: 52_920, credit_cents: null },
  { account: "cash", debit_cents: null, credit_cents: 52_920 },
];

/** What a figure's own lines add up to, signed the way the page signs them. */
function totalOf(target: BalanceTarget): number {
  const accounts = figureAccounts(target);
  return LINES.filter((line) => accounts.includes(line.account)).reduce(
    (sum, line) => sum + entryCents(line, target),
    0,
  );
}

describe("signing a figure's list", () => {
  it("reads debit up on the left and credit up on the right", () => {
    expect(figureMode("cash")).toBe("debit");
    expect(figureMode("receivable")).toBe("debit");
    expect(figureMode("left_total")).toBe("debit");
    expect(figureMode("payable")).toBe("credit");
    expect(figureMode("owners_equity")).toBe("credit");
    expect(figureMode("profit")).toBe("credit");
    expect(figureMode("right_total")).toBe("credit");
  });

  it("totals every figure, and the right side totals the left", () => {
    expect(totalOf("cash")).toBe(-62_920);
    expect(totalOf("receivable")).toBe(68_875);
    expect(totalOf("payable")).toBe(0);
    expect(totalOf("tax_payable")).toBe(8_875);
    expect(totalOf("owners_equity")).toBe(-50_000);
    expect(totalOf("profit")).toBe(47_080);

    const left = totalOf("left_total");
    const right = totalOf("right_total");
    expect(left).toBe(5_955);
    expect(right).toBe(left);
  });
});

describe("the accounts behind a figure", () => {
  it("reads one account, a column's own accounts and profit's seven", () => {
    expect(figureAccounts("cash")).toEqual(["cash"]);
    expect(figureAccounts("owners_equity")).toEqual(["owners_equity"]);
    expect(figureAccounts("left_total")).toEqual(["cash", "receivable"]);
    expect(figureAccounts("right_total")).toEqual([
      "payable",
      "tax_payable",
      "owners_equity",
      "revenue",
      "expense_software",
      "expense_contractors",
      "expense_travel",
      "expense_office",
      "expense_marketing",
      "expense_other",
    ]);
    expect(figureAccounts("profit")).toEqual([
      "revenue",
      "expense_software",
      "expense_contractors",
      "expense_travel",
      "expense_office",
      "expense_marketing",
      "expense_other",
    ]);
  });
});

function payload(
  left: BalanceSheetPayload["left"],
  right: BalanceSheetPayload["right"],
  leftTotal: number,
  rightTotal: number,
): BalanceSheetPayload {
  return {
    day: "2026-02-15",
    left,
    right,
    left_total_cents: leftTotal,
    right_total_cents: rightTotal,
    difference_cents: leftTotal - rightTotal,
  };
}

function shares(rows: { share: number }[]): number {
  return rows.reduce((sum, row) => sum + row.share, 0);
}

describe("the two bars' shares", () => {
  it("fills both bars when the sides are equal", () => {
    const series = barSeries(
      payload(
        [
          { account: "cash", balance_cents: 100 },
          { account: "receivable", balance_cents: 200 },
        ],
        [{ account: "payable", balance_cents: 300 }],
        300,
        300,
      ),
    );

    // Every share is against the one scale, so each side adds up to a whole
    // bar and equal sides stand level.
    expect(series.left.map((row) => row.share)).toEqual([1 / 3, 2 / 3]);
    expect(shares(series.left)).toBeCloseTo(1, 10);
    expect(shares(series.right)).toBeCloseTo(1, 10);
  });

  it("leaves the shorter side short of the scale", () => {
    const series = barSeries(
      payload(
        [
          { account: "cash", balance_cents: 100 },
          { account: "receivable", balance_cents: 100 },
        ],
        [{ account: "payable", balance_cents: 100 }],
        200,
        100,
      ),
    );

    // The larger total is the scale: the left side fills it, the right side
    // reaches half of it.
    expect(shares(series.left)).toBeCloseTo(1, 10);
    expect(shares(series.right)).toBeCloseTo(0.5, 10);
    expect(series.left.map((row) => row.share)).toEqual([0.5, 0.5]);
  });

  it("keeps a loss negative so it draws under the baseline", () => {
    const loss = payload(
      [
        { account: "cash", balance_cents: -62_920 },
        { account: "receivable", balance_cents: 68_875 },
      ],
      [
        { account: "payable", balance_cents: 60_000 },
        { account: "tax_payable", balance_cents: 8_875 },
        { account: "owners_equity", balance_cents: -50_000 },
        { account: "profit", balance_cents: -12_920 },
      ],
      5_955,
      5_955,
    );

    const series = barSeries(loss);
    const profit = series.right.find((row) => row.figure === "profit");

    expect(profit?.cents).toBe(-12_920);
    expect(profit?.share).toBeLessThan(0);
    expect(series.left.every((row) => row.share === row.cents / 5_955)).toBe(
      true,
    );
    expect(shares(series.right)).toBeCloseTo(1, 10);
  });
});
