import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ProfitAndLossFigures } from "../api/client";
import ProfitStatement from "./ProfitStatement";

afterEach(cleanup);

/** This period:350,000 of revenue against 257,920 of expenses. */
const figures: ProfitAndLossFigures = {
  revenue_cents: 350_000,
  expenses: {
    Software: 52_920,
    Contractors: 60_000,
    Travel: 0,
    Office: 85_000,
    Marketing: 45_000,
    Other: 15_000,
  },
  expenses_cents: 257_920,
  profit_cents: 92_080,
  margin_thousandths: 26_309,
};

/** The period before it, where three categories and Contractors have
 * nothing to compare against. */
const earlier: ProfitAndLossFigures = {
  revenue_cents: 300_000,
  expenses: {
    Software: 40_000,
    Contractors: 0,
    Travel: 10_000,
    Office: 0,
    Marketing: 0,
    Other: 0,
  },
  expenses_cents: 50_000,
  profit_cents: 250_000,
  margin_thousandths: 10_000,
};

/** The same period a year back with nothing at all in it. */
const empty: ProfitAndLossFigures = {
  revenue_cents: 0,
  expenses: {
    Software: 0,
    Contractors: 0,
    Travel: 0,
    Office: 0,
    Marketing: 0,
    Other: 0,
  },
  expenses_cents: 0,
  profit_cents: 0,
  margin_thousandths: null,
};

function renderStatement(previous: ProfitAndLossFigures = earlier) {
  const onPick = vi.fn();
  render(
    <ProfitStatement figures={figures} earlier={previous} onPick={onPick} />,
  );
  return onPick;
}

interface Row {
  label: string;
  amount: string;
  change: string;
}

function rows(): Row[] {
  return Array.from(
    document.querySelectorAll<HTMLTableRowElement>(
      ".pl-statement tbody tr:not(.pl-group)",
    ),
  ).map((row) => {
    const [amount, change] = Array.from(row.querySelectorAll("td")).map(
      (cell) => cell.textContent ?? "",
    );
    return {
      label: row.querySelector("th")?.textContent ?? "",
      amount,
      change,
    };
  });
}

describe("ProfitStatement", () => {
  it("shows the rows in order with their amounts", () => {
    renderStatement();

    expect(rows().map((row) => row.label)).toEqual([
      "Revenue",
      "Software",
      "Contractors",
      "Travel",
      "Office",
      "Marketing",
      "Other",
      "Total expenses",
      "Profit",
      "Profit margin",
    ]);
    expect(rows().map((row) => row.amount)).toEqual([
      "$3,500",
      "$529.20",
      "$600",
      "$0",
      "$850",
      "$450",
      "$150",
      "$2,579.20",
      "$920.80",
      "26.31%",
    ]);
    // The six sit under their own heading, between revenue and the totals.
    expect(document.querySelector(".pl-group")?.textContent).toBe("Expenses");
  });

  it("shows each figure's change from the period before", () => {
    renderStatement();

    expect(rows().map((row) => row.change)).toEqual([
      "+16.7%",
      "+32.3%",
      "New",
      "-100%",
      "New",
      "New",
      "New",
      "+415.8%",
      "-$1,579.20",
      "+16.309 points",
    ]);
  });

  it("reads New for every figure when the earlier period held nothing", () => {
    renderStatement(empty);

    for (const row of rows()) {
      expect(row.change, row.label).toBe("New");
    }
  });

  it("clicking a row reports its figure", () => {
    const onPick = renderStatement();

    for (const button of Array.from(
      document.querySelectorAll<HTMLButtonElement>(".pl-figure"),
    )) {
      fireEvent.click(button);
    }

    expect(onPick.mock.calls.map(([figure]) => figure)).toEqual([
      "revenue",
      "Software",
      "Contractors",
      "Travel",
      "Office",
      "Marketing",
      "Other",
      "expenses",
      "profit",
      "margin",
    ]);
  });
});
