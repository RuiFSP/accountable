import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BILL_CATEGORIES, CATEGORY_COLORS } from "../lib/bills";
import { monthLabel, type ProfitAndLossRow } from "../lib/charts";
import { formatUsd } from "../lib/money";
import ProfitAndLossChart from "./ProfitAndLossChart";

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

const monthKeys = [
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

/** Twelve months with something in every category, so every mark is drawn. */
const rows: ProfitAndLossRow[] = monthKeys.map((month, index) => {
  const categories = {
    Software: 10_000 + index * 100,
    Contractors: 20_000 + index * 100,
    Travel: 5_000 + index * 100,
    Office: 8_000 + index * 100,
    Marketing: 3_000 + index * 100,
    Other: 1_000 + index * 100,
  };
  const revenueCents = 100_000 + index * 10_000;
  const spent = BILL_CATEGORIES.reduce(
    (sum, category) => sum + categories[category],
    0,
  );
  return {
    month,
    label: monthLabel(month),
    revenueCents,
    categories,
    profitCents: revenueCents - spent,
  };
});

function renderChart(onPick = vi.fn()) {
  const view = render(<ProfitAndLossChart rows={rows} onPick={onPick} />);
  return { ...view, onPick };
}

/** Recharts draws each bar as a rectangle path, one group per series. */
function seriesGroups(container: HTMLElement): Element[] {
  return Array.from(container.querySelectorAll(".recharts-bar"));
}

function paths(group: Element | undefined | null): Element[] {
  return Array.from(group?.querySelectorAll("path") ?? []);
}

/** The rectangle's left edge, the x every segment of one stack shares. */
function xOf(path: Element | undefined): string {
  return path?.getAttribute("d")?.match(/^M\s*(-?[\d.]+)/)?.[1] ?? "";
}

describe("ProfitAndLossChart", () => {
  it("draws twelve months of revenue beside the stacked expenses and the profit line", () => {
    const { container } = renderChart();

    const groups = seriesGroups(container);
    // Revenue, then one group per expense category: seven bars a month.
    expect(groups).toHaveLength(7);
    expect(paths(groups[0])).toHaveLength(12);
    for (const group of groups) {
      expect(paths(group)).toHaveLength(12);
    }

    // The revenue bar sits beside the expense stack, and the six segments
    // share one slot of their own — that is what stacked means here.
    expect(xOf(paths(groups[0])[5])).not.toBe(xOf(paths(groups[1])[5]));
    expect(xOf(paths(groups[1])[5])).toBe(xOf(paths(groups[2])[5]));
    expect(xOf(paths(groups[5])[5])).toBe(xOf(paths(groups[6])[5]));

    const lines = Array.from(container.querySelectorAll(".recharts-line path"));
    expect(lines).toHaveLength(1);
    expect(
      lines[0].getAttribute("d")?.match(/-?[\d.]+,-?[\d.]+/g),
    ).toHaveLength(12);
    expect(lines[0].getAttribute("stroke-width")).toBe("3");
  });

  it("takes the category colors for the segments, sea green for revenue, coral for the profit line, and no raw hex", () => {
    const { container } = renderChart();

    const groups = seriesGroups(container);
    const fills = groups.map(
      (group) => new Set(paths(group).map((path) => path.getAttribute("fill"))),
    );
    expect(fills[0]).toEqual(new Set(["var(--color-sea-green)"]));
    BILL_CATEGORIES.forEach((category, index) => {
      expect(fills[index + 1], category).toEqual(
        new Set([CATEGORY_COLORS[category]]),
      );
    });
    const line = container.querySelector(".recharts-line path");
    expect(line?.getAttribute("stroke")).toBe("var(--color-coral)");

    // Not one mark anywhere wears a color the tokens don't hold
    // (look-and-feel decision 31).
    for (const mark of Array.from(
      container.querySelectorAll("[fill], [stroke]"),
    )) {
      for (const attribute of ["fill", "stroke"]) {
        const value = mark.getAttribute(attribute);
        expect(
          value === null || !/^#/.test(value),
          `${attribute}="${value}"`,
        ).toBe(true);
      }
    }
  });

  it("shows a month's figures in the shared tooltip when hovered", async () => {
    const { container } = renderChart();
    const wrapper = container.querySelector(".recharts-wrapper");
    expect(wrapper).toBeTruthy();

    fireEvent.mouseMove(wrapper as Element, { clientX: 200, clientY: 150 });

    const tooltip = await waitFor(() => {
      const found = container.querySelector(".recharts-default-tooltip");
      expect(found).toBeTruthy();
      return found as HTMLElement;
    });
    // Whichever month the cursor landed on, its own figures are behind it.
    const label =
      tooltip.querySelector(".recharts-tooltip-label")?.textContent ?? "";
    const row = rows.find((point) => point.label === label);
    expect(row, `no row labelled ${label}`).toBeTruthy();
    expect(tooltip.textContent).toContain("Revenue");
    expect(tooltip.textContent).toContain(formatUsd(row!.revenueCents));
    expect(tooltip.textContent).toContain("Total expenses");
    expect(tooltip.textContent).toContain(
      formatUsd(
        BILL_CATEGORIES.reduce(
          (sum, category) => sum + row!.categories[category],
          0,
        ),
      ),
    );
    expect(tooltip.textContent).toContain(formatUsd(row!.profitCents));
    expect(tooltip.textContent).toContain("Software");
    expect(tooltip.getAttribute("style")).toContain("var(--color-panel)");
    expect(tooltip.getAttribute("style")).toContain("var(--color-ink)");
    // The announcement every other chart's tooltip makes (dashboard
    // decision 24).
    expect(tooltip.getAttribute("role")).toBe("status");
    expect(tooltip.getAttribute("aria-live")).toBe("assertive");
    const cursor = container.querySelector(".recharts-tooltip-cursor");
    expect(cursor?.getAttribute("stroke")).toBe("var(--color-ink-muted)");
  });

  it("reports the month and the figure behind a click on a bar, a segment and the line", () => {
    const { container, onPick } = renderChart();

    const groups = seriesGroups(container);
    // The sixth month of the fixture, in every series.
    fireEvent.click(paths(groups[0])[5]);
    expect(onPick).toHaveBeenLastCalledWith("2026-05", "revenue");

    fireEvent.click(paths(groups[2])[5]);
    expect(onPick).toHaveBeenLastCalledWith("2026-05", "Contractors");

    const dot = container.querySelector('[aria-label="Profit, May"]');
    expect(dot).toBeTruthy();
    fireEvent.click(dot as Element);
    expect(onPick).toHaveBeenLastCalledWith("2026-05", "profit");
    expect(onPick).toHaveBeenCalledTimes(3);
  });

  it("opens the profit line's point with the keyboard too", () => {
    const { container, onPick } = renderChart();
    const dot = container.querySelector('[aria-label="Profit, May"]');

    expect(dot?.getAttribute("role")).toBe("button");
    expect(dot?.getAttribute("tabindex")).toBe("0");
    fireEvent.keyDown(dot as Element, { key: "Enter" });
    expect(onPick).toHaveBeenCalledWith("2026-05", "profit");
  });

  it("shows its marks in the legend, by name", () => {
    renderChart();

    const legend = document.querySelector(".pl-legend");
    expect(legend?.textContent).toContain("Revenue");
    expect(legend?.textContent).toContain("Profit");
    for (const category of BILL_CATEGORIES) {
      expect(legend?.textContent).toContain(category);
    }
  });
});
