import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CashFlow } from "../api/client";
import { formatUsd } from "../lib/money";
import CashFlowChart from "./CashFlowChart";

/**
 * jsdom has no layout to measure, so the chart container reports one fixed
 * size and Recharts draws its real SVG instead of waiting for a resize.
 */
class StubResizeObserver {
  private readonly callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
  }

  observe(target: Element) {
    this.callback(
      [
        { target, contentRect: { width: 600, height: 300 } },
      ] as unknown as ResizeObserverEntry[],
      this as unknown as ResizeObserver,
    );
  }

  unobserve() {}

  disconnect() {}
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", StubResizeObserver);
});

const months = [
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
  "2026-12",
];

const cashFlow: CashFlow = {
  months: months.map((month, index) => ({
    month,
    money_in_cents: (index + 1) * 10_000,
    money_out_cents: (index + 1) * 4_000,
    balance_cents: 100_000 + index * 10_000,
  })),
  today_cents: 210_000,
  forecast: [
    {
      end_date: "2026-12-31",
      balance_cents: 300_000,
      invoices: [
        {
          number: "INV-0042",
          expected_date: "2026-12-05",
          balance_cents: 90_000,
        },
      ],
      bills: [
        {
          supplier: "Vantage Software",
          due_date: "2026-12-10",
          expected_date: "2026-12-10",
          total_cents: 15_000,
        },
      ],
    },
    {
      end_date: "2027-01-31",
      balance_cents: 350_000,
      invoices: [
        {
          number: "INV-0043",
          expected_date: "2027-01-08",
          balance_cents: 40_000,
        },
      ],
      bills: [],
    },
    {
      end_date: "2027-02-28",
      balance_cents: 360_000,
      invoices: [],
      bills: [],
    },
  ],
  deals: [
    {
      name: "Warehouse upgrade",
      expected_date: "2026-12-20",
      expected_cents: 100_000,
    },
    {
      name: "Store rollout",
      expected_date: "2027-01-15",
      expected_cents: 50_000,
    },
    {
      name: "Too late renewal",
      expected_date: "2027-03-10",
      expected_cents: 10_000,
    },
  ],
};

/** The same months with no opening pair: bars only, no line, no forecast. */
const withoutPair: CashFlow = {
  ...cashFlow,
  months: cashFlow.months.map((month) => ({ ...month, balance_cents: null })),
  today_cents: null,
  forecast: [],
  deals: [],
};

function renderChart(payload: CashFlow = cashFlow) {
  return render(<CashFlowChart cashFlow={payload} />);
}

function barRects(container: HTMLElement): NodeListOf<Element> {
  // Recharts draws each bar as a rectangle path.
  return container.querySelectorAll(".recharts-bar path");
}

function linePaths(container: HTMLElement): Element[] {
  return Array.from(container.querySelectorAll(".recharts-line path"));
}

/** The points of a linear line path, as "x,y" in draw order. */
function pointsOf(path: Element | undefined | null): string[] {
  return path?.getAttribute("d")?.match(/-?[\d.]+,-?[\d.]+/g) ?? [];
}

describe("CashFlowChart", () => {
  it("draws 12 months of bars and the balance line", () => {
    const { container } = renderChart();

    // Money in and money out, one pair of bars per history month; the
    // forecast months carry no bars.
    expect(barRects(container)).toHaveLength(24);
    expect(container.querySelectorAll(".recharts-bar")).toHaveLength(2);
    expect(linePaths(container)).toHaveLength(2);
  });

  it("shows the bars with no line and no forecast when no pair is saved", () => {
    const { container } = renderChart(withoutPair);

    expect(barRects(container)).toHaveLength(24);
    expect(linePaths(container).every((path) => !path.getAttribute("d"))).toBe(
      true,
    );
    expect(container.querySelectorAll(".forecast-dot")).toHaveLength(0);
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("runs the dashed forecast from today's balance over the three month ends", () => {
    const { container } = renderChart();

    const [balance, forecast] = linePaths(container);
    expect(forecast?.getAttribute("stroke-dasharray")).toBe("6 4");
    // Four points: today's balance on the last history month, then Dec 31,
    // Jan 31 and Feb 28 — and the first is exactly where the solid line stops.
    const forecastPoints = pointsOf(forecast);
    expect(forecastPoints).toHaveLength(4);
    const balancePoints = pointsOf(balance);
    expect(balancePoints).toHaveLength(12);
    expect(forecastPoints[0]).toBe(balancePoints[balancePoints.length - 1]);
    expect(container.querySelectorAll(".forecast-dot")).toHaveLength(3);
  });

  it("starts with the band off, and turning it on never moves the forecast", () => {
    const { container } = renderChart();
    const before = pointsOf(linePaths(container)[1]).join("|");
    const toggle = screen.getByRole("switch", {
      name: "Likely deals",
    }) as HTMLInputElement;

    expect(toggle.checked).toBe(false);
    expect(
      container.querySelector('[fill="var(--color-cerulean)"]'),
    ).toBeNull();

    fireEvent.click(toggle);

    expect(toggle.checked).toBe(true);
    expect(
      container.querySelector('[fill="var(--color-cerulean)"]'),
    ).toBeTruthy();
    expect(pointsOf(linePaths(container)[1]).join("|")).toBe(before);
  });

  it("shows a month's figures in the shared tooltip style when hovered", async () => {
    const { container } = renderChart();
    const wrapper = container.querySelector(".recharts-wrapper");
    expect(wrapper).toBeTruthy();

    fireEvent.mouseMove(wrapper as Element, { clientX: 200, clientY: 150 });

    const tooltip = await waitFor(() => {
      const found = container.querySelector(".recharts-default-tooltip");
      expect(found).toBeTruthy();
      return found as HTMLElement;
    });
    // The fifth bucket of the fixture: May's money in, money out and balance.
    expect(tooltip.textContent).toContain("May");
    expect(tooltip.textContent).toContain("Money in");
    expect(tooltip.textContent).toContain(
      formatUsd(cashFlow.months[4].money_in_cents),
    );
    expect(tooltip.textContent).toContain(
      formatUsd(cashFlow.months[4].money_out_cents),
    );
    expect(tooltip.textContent).toContain(formatUsd(140_000));
    expect(tooltip.getAttribute("style")).toContain("var(--color-panel)");
    expect(tooltip.getAttribute("style")).toContain("var(--color-ink)");
    // The same announcement every other chart's tooltip makes (decision 24).
    expect(tooltip.getAttribute("role")).toBe("status");
    expect(tooltip.getAttribute("aria-live")).toBe("assertive");
    // And the cursor and the hovered point wear tokens, not raw colors
    // (decision 28): Recharts' own defaults are white and grey.
    const cursor = container.querySelector(".recharts-tooltip-cursor");
    expect(cursor?.getAttribute("stroke")).toBe("var(--color-ink-muted)");
    const crosshair = container.querySelectorAll(
      'circle[stroke="var(--color-panel)"]:not(.forecast-dot)',
    );
    expect(crosshair.length).toBeGreaterThan(0);
    for (const dot of crosshair) {
      expect(dot.getAttribute("fill")).toBe("var(--color-coral)");
      expect(dot.getAttribute("stroke")).not.toMatch(/^#/);
    }
  });

  it("opens a forecast month's list from its dot, and nothing from a past month", async () => {
    const { container } = renderChart();
    const dots = container.querySelectorAll(".forecast-dot");
    expect(dots).toHaveLength(3);

    fireEvent.click(dots[0]);

    const dialog = await screen.findByRole("dialog");
    const title = within(dialog).getByRole("heading", {
      name: "Forecast for Dec 31, 2026",
    });
    expect(title).toBeTruthy();
    for (const [label, figure] of [
      ["Invoices", "INV-0042"],
      ["Invoices", "Dec 5, 2026"],
      ["Invoices", formatUsd(90_000)],
      ["Bills", "Vantage Software"],
      ["Bills", "Dec 10, 2026"],
      ["Bills", formatUsd(15_000)],
      ["Likely deals", "Warehouse upgrade"],
      ["Likely deals", "Dec 20, 2026"],
      ["Likely deals", formatUsd(100_000)],
    ] as const) {
      expect(
        within(dialog).getByText(figure),
        `${label}: ${figure}`,
      ).toBeTruthy();
    }
    // The next month's deal and the deal after the window are nowhere here.
    expect(within(dialog).queryByText("Store rollout")).toBeNull();
    expect(within(dialog).queryByText("Too late renewal")).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    // A past month's dot belongs to the balance line: it opens nothing.
    const pastDot = container.querySelector(".recharts-dot");
    expect(pastDot).toBeTruthy();
    fireEvent.click(pastDot as Element);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lists the second forecast month's own arrivals", async () => {
    const { container } = renderChart();

    fireEvent.click(container.querySelectorAll(".forecast-dot")[1]);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("INV-0043")).toBeTruthy();
    expect(within(dialog).getByText("Store rollout")).toBeTruthy();
    expect(within(dialog).queryByText("INV-0042")).toBeNull();
    expect(within(dialog).queryByText("Warehouse upgrade")).toBeNull();
  });

  it("says so when a forecast month has nothing in it", async () => {
    const { container } = renderChart();

    fireEvent.click(container.querySelectorAll(".forecast-dot")[2]);

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText("Nothing is expected in this month."),
    ).toBeTruthy();
  });

  it("takes the brand's four chart tokens on its marks, with no raw hex", () => {
    const { container } = renderChart();
    fireEvent.click(screen.getByRole("switch", { name: "Likely deals" }));

    const bars = Array.from(container.querySelectorAll(".recharts-bar path"));
    const lines = Array.from(container.querySelectorAll(".recharts-line path"));
    const band = container.querySelector(
      '.recharts-area path[fill="var(--color-cerulean)"]',
    );

    // The four marks of decision 28: sea green and marigold bars, the coral
    // balance line and its dashed forecast, the cerulean band behind them.
    const fills = bars.map((bar) => bar.getAttribute("fill"));
    expect(
      fills.filter((fill) => fill === "var(--color-sea-green)"),
    ).toHaveLength(12);
    expect(
      fills.filter((fill) => fill === "var(--color-marigold)"),
    ).toHaveLength(12);
    expect(lines.map((line) => line.getAttribute("stroke"))).toEqual([
      "var(--color-coral)",
      "var(--color-coral)",
    ]);
    expect(band).toBeTruthy();

    // And no mark anywhere wears a raw hex.
    for (const mark of [...bars, ...lines, band as Element]) {
      for (const attribute of ["fill", "stroke"]) {
        const value = mark.getAttribute(attribute);
        expect(
          value === null || !/^#/.test(value),
          `${attribute}="${value}"`,
        ).toBe(true);
      }
    }
  });
});
