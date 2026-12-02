import { describe, expect, it } from "vitest";

import type { AccountEntry, ProfitAndLossFigures } from "../api/client";
import {
  changeOf,
  chartRange,
  currentPeriod,
  entryCents,
  eventLabel,
  figureAccounts,
  figureLabel,
  figureValue,
  formatChange,
  formatMargin,
  isCurrentPeriod,
  monthKey,
  nextPeriod,
  periodFromQuery,
  periodOf,
  previousPeriod,
  totalFigureOf,
  totalLabel,
} from "./pl";

/** The page's own day for every period test: 15 November 2026. */
const today = new Date(2026, 10, 15);

describe("periodOf", () => {
  it("builds the month, the quarter it sits in and its year from one anchor", () => {
    expect(periodOf("month", "2026-11")).toEqual({
      kind: "month",
      on: "2026-11",
      from: "2026-11-01",
      to: "2026-11-30",
      label: "Nov 2026",
    });
    expect(periodOf("quarter", "2026-11")).toEqual({
      kind: "quarter",
      on: "2026-11",
      from: "2026-10-01",
      to: "2026-12-31",
      label: "Q4 2026",
    });
    expect(periodOf("year", "2026-11")).toEqual({
      kind: "year",
      on: "2026-11",
      from: "2026-01-01",
      to: "2026-12-31",
      label: "2026",
    });
  });

  it("runs each quarter from its own first month to its last day", () => {
    expect(periodOf("quarter", "2026-02")).toMatchObject({
      from: "2026-01-01",
      to: "2026-03-31",
      label: "Q1 2026",
    });
    expect(periodOf("quarter", "2026-07")).toMatchObject({
      from: "2026-07-01",
      to: "2026-09-30",
      label: "Q3 2026",
    });
  });

  it("gives a leap February its own last day", () => {
    expect(periodOf("month", "2028-02").to).toBe("2028-02-29");
    expect(periodOf("month", "2026-02").to).toBe("2026-02-28");
  });

  it("takes the anchor month off a day, for the page's own clock", () => {
    expect(monthKey(new Date(2026, 10, 15))).toBe("2026-11");
    expect(monthKey(new Date(2026, 11, 31))).toBe("2026-12");
    expect(currentPeriod("month", today).on).toBe("2026-11");
  });
});

describe("stepping a period", () => {
  it("steps back one month, one quarter or one year at a time", () => {
    expect(previousPeriod(periodOf("month", "2026-11"))).toMatchObject({
      on: "2026-10",
      label: "Oct 2026",
    });
    expect(previousPeriod(periodOf("quarter", "2026-11"))).toMatchObject({
      on: "2026-08",
      label: "Q3 2026",
    });
    expect(previousPeriod(periodOf("year", "2026-11"))).toMatchObject({
      on: "2025-11",
      label: "2025",
    });
    // December against November, Q1 against Q4, 2026 against 2025.
    expect(previousPeriod(periodOf("month", "2026-12")).on).toBe("2026-11");
    expect(previousPeriod(periodOf("quarter", "2026-01"))).toMatchObject({
      on: "2025-10",
      label: "Q4 2025",
    });
    expect(previousPeriod(periodOf("year", "2026-01")).label).toBe("2025");
  });

  it("steps forward again and stops at the period holding today", () => {
    const earlier = periodOf("month", "2026-09");
    expect(nextPeriod(earlier, today)).toMatchObject({
      on: "2026-10",
      label: "Oct 2026",
    });

    const current = currentPeriod("month", today);
    expect(isCurrentPeriod(current, today)).toBe(true);
    expect(nextPeriod(current, today)).toEqual(current);
    expect(isCurrentPeriod(periodOf("month", "2026-10"), today)).toBe(false);
    expect(isCurrentPeriod(periodOf("month", "2027-01"), today)).toBe(false);
  });

  it("stops a quarter at the one holding today, whichever month of it", () => {
    const opened = periodOf("quarter", "2026-10");

    expect(isCurrentPeriod(opened, today)).toBe(true);
    expect(nextPeriod(opened, today)).toEqual(opened);
    expect(previousPeriod(opened).label).toBe("Q3 2026");
    expect(nextPeriod(periodOf("year", "2025-06"), today)).toMatchObject({
      label: "2026",
    });
  });

  it("clamps a future month, quarter or year to the one holding today", () => {
    // A ?kind=&on= naming a period still to come reads as the period
    // holding today, and a step from it goes no further than that period
    // either (accounting decision 20) — never into a future of zeros.
    for (const kind of ["month", "quarter", "year"] as const) {
      const current = currentPeriod(kind, today);
      expect(periodFromQuery(kind, "2027-05", today)).toEqual(current);
      expect(nextPeriod(periodOf(kind, "2027-05"), today)).toEqual(current);
    }
  });
});

describe("periodFromQuery", () => {
  it("takes the kind and anchor the query string names", () => {
    expect(periodFromQuery("quarter", "2026-02", today)).toMatchObject({
      kind: "quarter",
      on: "2026-02",
      label: "Q1 2026",
    });
    expect(periodFromQuery("year", "2024-06", today).label).toBe("2024");
  });

  it("opens on the current month when the pair is absent or wrong", () => {
    const expected = currentPeriod("month", today);
    expect(periodFromQuery(null, null, today)).toEqual(expected);
    expect(periodFromQuery("quarter", null, today)).toEqual(expected);
    expect(periodFromQuery("fortnight", "2026-11", today)).toEqual(expected);
    expect(periodFromQuery("month", "2026-13", today)).toEqual(expected);
    expect(periodFromQuery("month", "november", today)).toEqual(expected);
  });
});

describe("changeOf", () => {
  it("gives a signed percentage when the earlier figure is non-zero", () => {
    expect(changeOf(150_000, 100_000, "percent")).toEqual({
      kind: "percent",
      percent: 50,
    });
    expect(changeOf(75_000, 100_000, "percent")).toEqual({
      kind: "percent",
      percent: -25,
    });
    expect(formatChange(changeOf(150_000, 100_000, "percent"))).toBe("+50%");
    expect(formatChange(changeOf(75_000, 100_000, "percent"))).toBe("-25%");
    expect(formatChange(changeOf(112_500, 100_000, "percent"))).toBe("+12.5%");
  });

  it("reads New when the earlier figure is zero, whatever the basis", () => {
    // Zero revenue: a percentage would divide by it...
    expect(changeOf(100_000, 0, "percent")).toEqual({ kind: "new" });
    // ...and zero profit in a period that was not empty reaches New before
    // any difference is worked out, so one rule covers every figure.
    expect(changeOf(500_000, 0, "money")).toEqual({ kind: "new" });
    expect(changeOf(5_000, 0, "points")).toEqual({ kind: "new" });
    expect(formatChange(changeOf(500_000, 0, "money"))).toBe("New");
  });

  it("reads New when the earlier period held nothing", () => {
    expect(changeOf(100_000, null, "percent")).toEqual({ kind: "new" });
    expect(changeOf(0, null, "money")).toEqual({ kind: "new" });
    // A margin with no revenue to divide by has no figure to compare either.
    expect(changeOf(null, 47_080, "points")).toEqual({ kind: "new" });
    expect(formatChange(changeOf(null, 47_080, "points"))).toBe("New");
  });

  it("gives a money difference for profit and points for the margin", () => {
    expect(changeOf(190_000, 47_080, "money")).toEqual({
      kind: "money",
      cents: 142_920,
    });
    expect(changeOf(47_080, 190_000, "money")).toEqual({
      kind: "money",
      cents: -142_920,
    });
    expect(changeOf(12_345, 10_000, "points")).toEqual({
      kind: "points",
      thousandths: 2_345,
    });
    expect(formatChange(changeOf(190_000, 47_080, "money"))).toBe("+$1,429.20");
    expect(formatChange(changeOf(47_080, 190_000, "money"))).toBe("-$1,429.20");
    expect(formatChange(changeOf(12_345, 10_000, "points"))).toBe(
      "+2.345 points",
    );
    expect(formatChange(changeOf(9_000, 10_000, "points"))).toBe("-1 point");
  });

  it("never divides by zero", () => {
    // Every shape the zero takes: a zero base, a period with nothing in it
    // and a figure that has no value at all.
    for (const basis of ["percent", "money", "points"] as const) {
      expect(changeOf(100, 0, basis)).toEqual({ kind: "new" });
      expect(changeOf(100, null, basis)).toEqual({ kind: "new" });
      expect(changeOf(null, 100, basis)).toEqual({ kind: "new" });
    }
    expect(changeOf(0, 100, "percent")).toEqual({
      kind: "percent",
      percent: -100,
    });
    expect(formatChange(changeOf(0, 100, "percent"))).toBe("-100%");
  });
});

describe("formatMargin", () => {
  it("formats the margin as a percentage of the revenue behind it", () => {
    expect(formatMargin(47_080)).toBe("47.08%");
    expect(formatMargin(39_166)).toBe("39.17%");
    expect(formatMargin(50_000)).toBe("50%");
    expect(formatMargin(0)).toBe("0%");
    expect(formatMargin(-10_000)).toBe("-10%");
  });

  it("reads a null margin — no revenue to divide by — as a dash", () => {
    expect(formatMargin(null)).toBe("—");
  });
});

describe("eventLabel", () => {
  it("puts plain words to the events behind a figure", () => {
    expect(eventLabel("issue_invoice")).toBe("Invoice issued");
    expect(eventLabel("void_invoice")).toBe("Invoice voided");
    expect(eventLabel("add_bill")).toBe("Bill added");
    expect(eventLabel("change_bill")).toBe("Bill changed");
    expect(eventLabel("delete_bill")).toBe("Bill deleted");
    expect(eventLabel("record_payment")).toBe("Payment recorded");
    expect(eventLabel("opening_balance")).toBe("Opening balance");
  });

  it("shows an event it has no words for as it is stored", () => {
    expect(eventLabel("something_new")).toBe("something_new");
  });
});

describe("chartRange", () => {
  it("covers the last twelve months, ending with the one today is in", () => {
    expect(chartRange(today)).toEqual({ from: "2025-12-01", to: "2026-11-30" });
    // A leap February is the window's own last day.
    expect(chartRange(new Date(2028, 1, 10))).toEqual({
      from: "2027-03-01",
      to: "2028-02-29",
    });
  });
});

describe("figureLabel", () => {
  it("names each figure the way the statement does", () => {
    expect(figureLabel("revenue")).toBe("Revenue");
    expect(figureLabel("Software")).toBe("Software");
    expect(figureLabel("Other")).toBe("Other");
    expect(figureLabel("expenses")).toBe("Total expenses");
    expect(figureLabel("profit")).toBe("Profit");
    expect(figureLabel("margin")).toBe("Profit margin");
  });
});

describe("figureAccounts", () => {
  it("takes one account for a figure the books keep on one", () => {
    expect(figureAccounts("revenue")).toEqual(["revenue"]);
    expect(figureAccounts("Software")).toEqual(["expense_software"]);
    expect(figureAccounts("Other")).toEqual(["expense_other"]);
  });

  it("takes the six for total expenses and those plus revenue for profit", () => {
    const six = figureAccounts("expenses");
    expect(six).toEqual([
      "expense_software",
      "expense_contractors",
      "expense_travel",
      "expense_office",
      "expense_marketing",
      "expense_other",
    ]);
    expect(figureAccounts("profit")).toEqual(["revenue", ...six]);
    // The margin opens the same entries as the profit it is computed from.
    expect(figureAccounts("margin")).toEqual(figureAccounts("profit"));
  });
});

describe("figureValue", () => {
  it("reads each figure out of the period's own figures", () => {
    const figures: ProfitAndLossFigures = {
      revenue_cents: 350_000,
      expenses: {
        Software: 52_920,
        Contractors: 0,
        Travel: 0,
        Office: 0,
        Marketing: 0,
        Other: 0,
      },
      expenses_cents: 52_920,
      profit_cents: 297_080,
      margin_thousandths: 47_080,
    };

    expect(figureValue("revenue", figures)).toBe(350_000);
    expect(figureValue("Software", figures)).toBe(52_920);
    expect(figureValue("expenses", figures)).toBe(52_920);
    expect(figureValue("profit", figures)).toBe(297_080);
    expect(figureValue("margin", figures)).toBe(47_080);
    // A margin with no revenue has no figure to read.
    expect(
      figureValue("margin", { ...figures, margin_thousandths: null }),
    ).toBeNull();
  });
});

describe("totalFigureOf", () => {
  it("takes every figure's own total but the margin's, which totals the profit", () => {
    expect(totalFigureOf("margin")).toBe("profit");
    expect(totalFigureOf("revenue")).toBe("revenue");
    expect(totalFigureOf("Software")).toBe("Software");
    expect(totalFigureOf("expenses")).toBe("expenses");
    expect(totalFigureOf("profit")).toBe("profit");
  });
});

describe("totalLabel", () => {
  it("prefixes the total without stuttering on a figure already named one", () => {
    expect(totalLabel("revenue")).toBe("Total Revenue");
    expect(totalLabel("Software")).toBe("Total Software");
    expect(totalLabel("profit")).toBe("Total Profit");
    expect(totalLabel("margin")).toBe("Total Profit");
    // "Total expenses" already says it is the total: never "Total Total
    // expenses" (the ui-check finding on this change).
    expect(totalLabel("expenses")).toBe("Total expenses");
  });
});

function entry(partial: Partial<AccountEntry>): AccountEntry {
  return {
    entry_id: 1,
    entry_date: "2026-11-01",
    event: "issue_invoice",
    record_kind: "invoice",
    record_id: 7,
    reverses_entry_id: null,
    debit_cents: null,
    credit_cents: null,
    created_by: null,
    account: "revenue",
    ...partial,
  };
}

describe("entryCents", () => {
  it("signs a line the way it moves the figure it sits behind", () => {
    const issued = entry({ credit_cents: 100_000 });
    const voided = entry({ debit_cents: 40_000, event: "void_invoice" });
    const billed = entry({
      account: "expense_software",
      event: "add_bill",
      record_kind: "bill",
      debit_cents: 52_920,
    });
    const deleted = entry({
      account: "expense_marketing",
      event: "delete_bill",
      record_kind: "bill",
      credit_cents: 45_000,
    });

    // Revenue grows with credits, an expense with debits...
    expect(entryCents(issued, "revenue")).toBe(100_000);
    expect(entryCents(voided, "revenue")).toBe(-40_000);
    expect(entryCents(billed, "Software")).toBe(52_920);
    expect(entryCents(deleted, "Marketing")).toBe(-45_000);
    expect(entryCents(billed, "expenses")).toBe(52_920);

    // ...and profit takes the credit side of both, so one list adds up to it.
    expect(entryCents(issued, "profit")).toBe(100_000);
    expect(entryCents(billed, "profit")).toBe(-52_920);
    expect(entryCents(deleted, "profit")).toBe(45_000);
    expect(entryCents(issued, "margin")).toBe(100_000);
  });
});
