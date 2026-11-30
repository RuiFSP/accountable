import { describe, expect, it } from "vitest";

import type {
  CashFlow,
  DashboardPayload,
  ProfitAndLossPayload,
} from "../api/client";
import { BILL_CATEGORIES, CATEGORY_COLORS } from "./bills";
import {
  agingRows,
  cashFlowRows,
  chartMonths,
  funnelBars,
  monthDayLabel,
  monthLabel,
  monthYearLabel,
  paymentMonths,
  profitAndLossRows,
  spendingBars,
} from "./charts";
import { formatUsd } from "./money";

const twelveMonths = [
  "2025-07",
  "2025-08",
  "2025-09",
  "2025-10",
  "2025-11",
  "2025-12",
  "2026-01",
  "2026-02",
  "2026-03",
  "2026-04",
  "2026-05",
  "2026-06",
];

const won: DashboardPayload["won"] = {
  months: twelveMonths.map((month, index) => ({
    month,
    revenue_cents: index * 100_000,
    deals: index % 2,
  })),
  total_revenue_cents: 6_600_000,
  total_deals: 6,
};

const funnel: DashboardPayload["funnel"] = {
  stages: [
    { stage: "New", count: 2, value_cents: 100_000, expected_cents: 10_000 },
    { stage: "Qualified", count: 0, value_cents: 0, expected_cents: 0 },
    {
      stage: "Proposal",
      count: 1,
      value_cents: 200_000,
      expected_cents: 100_000,
    },
    {
      stage: "Negotiation",
      count: 1,
      value_cents: 50_000,
      expected_cents: 37_500,
    },
  ],
  won_12m_cents: 6_600_000,
  won_12m_count: 6,
  lost_cents: 50_000,
  lost_count: 1,
};

describe("month labels", () => {
  it("formats buckets for axes and the subtitle", () => {
    expect(monthLabel("2025-12")).toBe("Dec");
    expect(monthLabel("2026-01")).toBe("Jan");
    expect(monthYearLabel("2026-01")).toBe("Jan 2026");
  });
});

describe("chartMonths", () => {
  it("maps the payload into the12 plotted buckets", () => {
    const points = chartMonths(won);

    expect(points).toHaveLength(12);
    expect(points[0]).toEqual({ label: "Jul", revenueCents: 0, deals: 0 });
    expect(points[5]).toEqual({
      label: "Dec",
      revenueCents: 500_000,
      deals: 1,
    });
    expect(points[11]).toEqual({
      label: "Jun",
      revenueCents: 1_100_000,
      deals: 1,
    });
  });
});

describe("funnelBars", () => {
  it("sizes each stage against the widest open stage", () => {
    const rows = funnelBars(funnel);

    expect(rows.map((row) => row.stage)).toEqual([
      "New",
      "Qualified",
      "Proposal",
      "Negotiation",
    ]);
    expect(rows[0]).toEqual({
      stage: "New",
      count: 2,
      valueCents: 100_000,
      share: 0.5,
    });
    expect(rows[2].share).toBe(1); // Proposal is the widest
    expect(rows[1].share).toBe(0); // an empty stage draws no bar
  });

  it("never divides by zero when every stage is empty", () => {
    const empty = {
      ...funnel,
      stages: funnel.stages.map((row) => ({ ...row, value_cents: 0 })),
    };
    expect(funnelBars(empty).every((row) => row.share === 0)).toBe(true);
  });
});

const money: DashboardPayload["money"] = {
  owed_cents: 1_800_000,
  overdue_cents: 700_000,
  aging: [
    { bucket: "not yet due", cents: 1_100_000 },
    { bucket: "1 to 30", cents: 400_000 },
    { bucket: "31 to 60", cents: 200_000 },
    { bucket: "61 to 90", cents: 100_000 },
    { bucket: "over 90", cents: 0 },
  ],
  payments: twelveMonths.map((month, index) => ({
    month,
    cents: index * 5_000,
  })),
};

describe("paymentMonths", () => {
  it("labels the payments the way the other charts label months", () => {
    const points = paymentMonths(money);

    expect(points).toHaveLength(12);
    expect(points[0]).toEqual({ label: "Jul", cents: 0 });
    expect(points[11]).toEqual({ label: "Jun", cents: 55_000 });
  });
});

describe("agingRows", () => {
  it("sizes each bucket against the largest, oldest money widest", () => {
    const rows = agingRows(money);

    expect(rows.map((row) => row.bucket)).toEqual([
      "not yet due",
      "1 to 30",
      "31 to 60",
      "61 to 90",
      "over 90",
    ]);
    expect(rows.map((row) => row.share)).toEqual([
      1,
      4 / 11,
      2 / 11,
      1 / 11,
      0,
    ]);
    expect(rows.map((row) => row.cents)).toEqual([
      1_100_000, 400_000, 200_000, 100_000, 0,
    ]);
  });

  it("never divides by zero when nothing is owed", () => {
    const empty = agingRows({
      ...money,
      aging: money.aging.map((row) => ({ ...row, cents: 0 })),
    });

    expect(empty.every((row) => row.share === 0)).toBe(true);
  });
});

function month(
  key: string,
  entries: Partial<Record<string, number>> = {},
): DashboardPayload["payables"]["spending"][number] {
  const categories = Object.fromEntries(
    BILL_CATEGORIES.map((category) => [category, entries[category] ?? 0]),
  ) as DashboardPayload["payables"]["spending"][number]["categories"];
  return { month: key, categories };
}

const spending: DashboardPayload["payables"]["spending"] = [
  month("2025-07"),
  month("2025-08", { Software: 12_000 }),
  month("2025-09"),
  month("2025-10"),
  month("2025-11"),
  month("2025-12"),
  month("2026-01", { Software: 24_000, Contractors: 6_000 }),
  month("2026-02"),
  month("2026-03"),
  month("2026-04"),
  month("2026-05"),
  month("2026-06"),
];

describe("spendingBars", () => {
  it("builds the 12 months and keeps the zero ones", () => {
    const bars = spendingBars(spending);

    expect(bars).toHaveLength(12);
    expect(bars.map((bar) => bar.month)).toEqual(
      spending.map((row) => row.month),
    );
    expect(bars[0].label).toBe("Jul");
    const zero = bars.find((bar) => bar.month === "2025-09");
    expect(zero?.totalCents).toBe(0);
  });

  it("splits a month by category, each in its color", () => {
    const bars = spendingBars(spending);
    const split = bars.find((bar) => bar.month === "2026-01");

    expect(split?.totalCents).toBe(30_000);
    expect(split?.segments.map((segment) => segment.category)).toEqual(
      BILL_CATEGORIES,
    );
    expect(split?.segments.map((segment) => segment.cents)).toEqual([
      24_000, 6_000, 0, 0, 0, 0,
    ]);
    expect(split?.segments.map((segment) => segment.color)).toEqual(
      BILL_CATEGORIES.map((category) => CATEGORY_COLORS[category]),
    );
  });

  it("sizes segments against the tallest month", () => {
    const bars = spendingBars(spending);
    const split = bars.find((bar) => bar.month === "2026-01");

    expect(split?.segments[0].share).toBeCloseTo(0.8, 5);
    expect(split?.segments[1].share).toBeCloseTo(0.2, 5);
  });

  it("never divides by zero when every month is empty", () => {
    const empty = spending.map((row) => month(row.month));
    expect(
      spendingBars(empty).every((bar) =>
        bar.segments.every((segment) => segment.share === 0),
      ),
    ).toBe(true);
  });
});

const profitAndLossMonths = [
  "2025-12",
  "2026-01",
  "2026-02",
  "2026-03",
  "2026-04",
  "2026-05",
  "2026-06",
  "2026-07",
  "2026-08",
  "2026-09",
  "2026-10",
  "2026-11",
];

/** One month's figures: a tenth of the index in revenue, a hundredth in
 * Software, the rest empty. */
function plFigures(index: number) {
  const software = index * 1_000;
  const revenue = index * 10_000;
  return {
    revenue_cents: revenue,
    expenses: {
      Software: software,
      Contractors: 0,
      Travel: 0,
      Office: 0,
      Marketing: 0,
      Other: 0,
    },
    expenses_cents: software,
    profit_cents: revenue - software,
    margin_thousandths: null,
  };
}

const profitAndLoss: ProfitAndLossPayload = {
  from: "2025-12-01",
  to: "2026-11-30",
  months: profitAndLossMonths.map((month, index) => ({
    month,
    ...plFigures(index),
  })),
  // The indices 0 to 11 sum to 66.
  totals: plFigures(66),
};

describe("profitAndLossRows", () => {
  it("keeps the months in order with their labels", () => {
    const rows = profitAndLossRows(profitAndLoss);

    expect(rows).toHaveLength(12);
    expect(rows.map((row) => row.month)).toEqual(
      profitAndLoss.months.map((row) => row.month),
    );
    expect(rows.map((row) => row.label)).toEqual([
      "Dec",
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
    ]);
  });

  it("carries revenue, all six categories and profit as cents", () => {
    const rows = profitAndLossRows(profitAndLoss);

    expect(rows[1]).toEqual({
      month: "2026-01",
      label: "Jan",
      revenueCents: 10_000,
      categories: {
        Software: 1_000,
        Contractors: 0,
        Travel: 0,
        Office: 0,
        Marketing: 0,
        Other: 0,
      },
      profitCents: 9_000,
    });
    expect(rows[11].revenueCents).toBe(110_000);
    expect(rows[11].categories.Software).toBe(11_000);
    expect(rows[11].profitCents).toBe(99_000);
    expect(Object.keys(rows[11].categories)).toEqual(BILL_CATEGORIES);
  });

  it("never drops a month with nothing in it", () => {
    const rows = profitAndLossRows({
      ...profitAndLoss,
      months: [{ month: "2026-01", ...plFigures(0) }],
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ month: "2026-01", revenueCents: 0 });
    expect(rows[0].profitCents).toBe(0);
    expect(
      BILL_CATEGORIES.every((category) => rows[0].categories[category] === 0),
    ).toBe(true);
  });
});

const cashFlow: CashFlow = {
  months: twelveMonths.map((month, index) => ({
    month,
    money_in_cents: 10_000 + index,
    money_out_cents: 4_000 + index,
    balance_cents: index < 2 ? null : -195_000,
  })),
  today_cents: 200_000,
  forecast: [
    {
      end_date: "2026-07-31",
      balance_cents: 250_000,
      invoices: [
        {
          number: "INV-0042",
          expected_date: "2026-07-05",
          balance_cents: 90_000,
        },
      ],
      bills: [
        {
          supplier: "Vantage Software",
          due_date: "2026-07-10",
          expected_date: "2026-07-10",
          total_cents: 15_000,
        },
      ],
    },
    { end_date: "2026-08-31", balance_cents: 260_000, invoices: [], bills: [] },
    { end_date: "2026-09-30", balance_cents: 270_000, invoices: [], bills: [] },
  ],
  deals: [],
};

describe("cashFlowRows", () => {
  it("keeps the 12 months in order with their labels and their cents", () => {
    const rows = cashFlowRows(cashFlow);

    expect(rows).toHaveLength(15);
    expect(rows.slice(0, 12).map((row) => row.label)).toEqual([
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
    ]);
    expect(rows[0]).toEqual({
      label: "Jul",
      moneyInCents: 10_000,
      moneyOutCents: 4_000,
      balanceCents: null,
      forecastCents: null,
      forecast: null,
    });
    expect(rows[11].moneyInCents).toBe(10_000 + 11);
  });

  it("starts the forecast at today's balance and carries each month's list", () => {
    const rows = cashFlowRows(cashFlow);

    expect(rows[11].forecastCents).toBe(200_000);
    expect(rows[11].forecast).toBeNull();
    expect(rows[12]).toEqual({
      label: "Jul 31",
      moneyInCents: null,
      moneyOutCents: null,
      balanceCents: null,
      forecastCents: 250_000,
      forecast: cashFlow.forecast[0],
    });
    expect(rows[14].label).toBe("Sep 30");
    expect(rows[14].forecastCents).toBe(270_000);
  });

  it("keeps a negative balance a number that formats below zero", () => {
    const rows = cashFlowRows(cashFlow);

    expect(rows[2].balanceCents).toBe(-195_000);
    expect(formatUsd(rows[2].balanceCents ?? 0)).toBe("-$1,950");
  });

  it("draws no forecast at all without an opening pair", () => {
    const rows = cashFlowRows({
      ...cashFlow,
      today_cents: null,
      forecast: [],
    });

    expect(rows).toHaveLength(12);
    expect(rows.every((row) => row.forecastCents === null)).toBe(true);
    expect(rows.every((row) => row.forecast === null)).toBe(true);
  });
});

describe("monthDayLabel", () => {
  it("labels a forecast month end with its day", () => {
    expect(monthDayLabel("2026-12-31")).toBe("Dec 31");
    expect(monthDayLabel("2027-01-31")).toBe("Jan 31");
  });
});
