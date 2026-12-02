/** The balance sheet's two bars: the six segments in their own colors on the
 * one scale, the tooltip each side announces, and a figure with nothing in
 * it drawing nothing (accounting decision 25, look-and-feel decision 33). */

import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BalanceSheetPayload } from "../api/accounting";
import { BALANCE_COLORS } from "../lib/balance";
import BalanceSheetBars from "./BalanceSheetBars";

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

/** The sample's own figures on a day both sides agree on. */
function reply(
  overrides: Partial<BalanceSheetPayload> = {},
): BalanceSheetPayload {
  return {
    day: "2026-12-01",
    left: [
      { account: "cash", balance_cents: 7_071_989 },
      { account: "receivable", balance_cents: 4_583_638 },
    ],
    right: [
      { account: "payable", balance_cents: 536_760 },
      { account: "tax_payable", balance_cents: 1_317_051 },
      { account: "owners_equity", balance_cents: 2_500_000 },
      { account: "profit", balance_cents: 7_301_816 },
    ],
    left_total_cents: 11_655_627,
    right_total_cents: 11_655_627,
    difference_cents: 0,
    ...overrides,
  };
}

/** The drawn segments, in the order the bars are stacked. */
function segments(container: HTMLElement): SVGPathElement[] {
  return Array.from(container.querySelectorAll("path.recharts-rectangle"));
}

/** The middle of the bar a segment belongs to, for hovering that side. */
function centerX(path: SVGPathElement): number {
  return (
    Number(path.getAttribute("x")) + Number(path.getAttribute("width")) / 2
  );
}

async function hover(
  container: HTMLElement,
  path: SVGPathElement,
  side: string,
): Promise<HTMLElement> {
  fireEvent.mouseMove(container.querySelector(".recharts-wrapper") as Element, {
    clientX: centerX(path),
    clientY: 120,
  });
  // Wait for this side's own figures: the tooltip element itself is still
  // there from the hover before it.
  return waitFor(() => {
    const found = container.querySelector(".recharts-default-tooltip");
    expect(found?.textContent ?? "").toContain(side);
    return found as HTMLElement;
  });
}

describe("BalanceSheetBars", () => {
  it("stacks the six figures in their colors, drawn at once", () => {
    const { container } = render(<BalanceSheetBars reply={reply()} />);

    // Animation is off, so the figures are on the page the moment it draws
    // rather than arriving through a transition the test would wait for.
    const paths = segments(container);
    expect(paths).toHaveLength(6);
    expect(paths.map((path) => path.getAttribute("fill"))).toEqual([
      BALANCE_COLORS.cash,
      BALANCE_COLORS.receivable,
      BALANCE_COLORS.payable,
      BALANCE_COLORS.tax_payable,
      BALANCE_COLORS.owners_equity,
      BALANCE_COLORS.profit,
    ]);
    // Two segments on the left bar, four on the right: each figure once.
    expect(paths.every((path) => Number(path.getAttribute("height")) > 0)).toBe(
      true,
    );
    expect(container.querySelector("animate")).toBeNull();
  });

  it("announces each side's figures in money under the charts' own role", async () => {
    const { container } = render(<BalanceSheetBars reply={reply()} />);
    const paths = segments(container);

    // The left bar: what the business owns, both of its figures in money.
    const left = await hover(container, paths[0], "What the business owns");
    expect(left.getAttribute("role")).toBe("status");
    expect(left.getAttribute("aria-live")).toBe("assertive");
    // The same tokens the dashboard's charts carry.
    expect(left.getAttribute("style")).toContain("var(--color-panel)");
    expect(left.getAttribute("style")).toContain("var(--color-ink)");
    expect(
      container.querySelector(".recharts-tooltip-cursor")?.getAttribute("fill"),
    ).toBe("var(--color-page)");
    expect(left.textContent).toContain("What the business owns");
    expect(left.textContent).toContain("Cash: $70,719.89");
    expect(left.textContent).toContain("Receivable: $45,836.38");
    expect(left.textContent).not.toContain("Payable");

    // The right bar: its own four figures, profit named beside its color.
    const right = await hover(
      container,
      paths[2],
      "What it owes and what belongs to the owner",
    );
    expect(right.getAttribute("role")).toBe("status");
    expect(right.textContent).toContain("Payable: $5,367.60");
    expect(right.textContent).toContain("Tax payable: $13,170.51");
    expect(right.textContent).toContain("Owner's equity: $25,000");
    expect(right.textContent).toContain("Profit to date: $73,018.16");
    expect(right.textContent).not.toContain("Cash:");
  });

  it("draws nothing for a figure with nothing in it", () => {
    const { container } = render(
      <BalanceSheetBars
        reply={reply({
          right: [
            { account: "payable", balance_cents: 536_760 },
            { account: "tax_payable", balance_cents: 0 },
            { account: "owners_equity", balance_cents: 2_500_000 },
            { account: "profit", balance_cents: 7_301_816 },
          ],
          right_total_cents: 3_036_760,
        })}
      />,
    );

    // Five figures hold money, so five segments are drawn: the empty one
    // divides nothing and paints nothing.
    const paths = segments(container);
    expect(paths).toHaveLength(5);
    expect(paths.map((path) => path.getAttribute("fill"))).not.toContain(
      BALANCE_COLORS.tax_payable,
    );
  });

  it("draws a loss below the baseline in its own color", () => {
    const { container } = render(
      <BalanceSheetBars
        reply={reply({
          right: [
            { account: "payable", balance_cents: 60_000 },
            { account: "tax_payable", balance_cents: 8_875 },
            { account: "owners_equity", balance_cents: -50_000 },
            { account: "profit", balance_cents: -12_920 },
          ],
          left: [
            { account: "cash", balance_cents: -62_920 },
            { account: "receivable", balance_cents: 68_875 },
          ],
          left_total_cents: 5_955,
          right_total_cents: 5_955,
          difference_cents: 0,
        })}
      />,
    );

    // Every figure is drawn once, and the negatives stack down from the zero
    // line rather than up as positive blocks: the payable bar ends where the
    // owner's equity bar begins, and profit hangs under it.
    const paths = segments(container);
    expect(paths).toHaveLength(6);
    expect(paths.map((path) => path.getAttribute("fill"))).toContain(
      BALANCE_COLORS.profit,
    );
    const [, , payable, , equity, profit] = paths;
    const top = (path: SVGPathElement): number =>
      Number(path.getAttribute("y")) + Number(path.getAttribute("height"));
    const zeroLine = top(payable);
    // Equity hangs below the line profit hangs below equity.
    expect(top(equity)).toBeCloseTo(zeroLine, 3);
    expect(top(profit)).toBeCloseTo(Number(equity.getAttribute("y")), 3);
    // And the two negatives reach as far down as the books hold.
    expect(Number(equity.getAttribute("y"))).toBeGreaterThan(zeroLine);
    expect(Number(profit.getAttribute("y"))).toBeGreaterThan(zeroLine);
  });
});
