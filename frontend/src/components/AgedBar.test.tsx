import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AgedRow } from "../api/accounting";
import { AGING_BUCKETS, AGING_COLORS } from "../lib/invoice";
import AgedBar from "./AgedBar";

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

/** One organization with every one of its five buckets filled. */
function row(cents: number[]): AgedRow {
  return {
    organization_id: 7,
    organization: "Northwind Traders",
    buckets: AGING_BUCKETS.map((bucket, index) => ({
      bucket,
      cents: cents[index],
    })),
    total_cents: cents.reduce((sum, part) => sum + part, 0),
    documents: [],
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", StubResizeObserver);
});

/** The drawn segments, in the order the bars are stacked. */
function segments(container: HTMLElement): SVGPathElement[] {
  return Array.from(container.querySelectorAll("path.recharts-rectangle"));
}

describe("AgedBar", () => {
  it("stacks the five segments in the ramp's colors, drawn at once", () => {
    const cents = [10_000, 20_000, 30_000, 40_000, 50_000];
    const { container } = render(<AgedBar row={row(cents)} />);

    // Animation is off, so the figures are on the page the moment it draws
    // rather than arriving through a transition the test would have to wait
    // for.
    const paths = segments(container);
    expect(paths).toHaveLength(AGING_BUCKETS.length);
    expect(paths.map((path) => path.getAttribute("fill"))).toEqual(
      AGING_BUCKETS.map((bucket) => AGING_COLORS[bucket]),
    );
    // Each segment is its own share of this organization's total, so the five
    // add up to the whole bar: composition against itself, not against the
    // largest organization.
    const widths = paths.map((path) => Number(path.getAttribute("width")));
    const drawn = widths.reduce((sum, width) => sum + width, 0);
    const owed = cents.reduce((sum, part) => sum + part, 0);
    expect(widths.every((width) => width > 0)).toBe(true);
    for (const [index, width] of widths.entries()) {
      expect(width / drawn).toBeCloseTo(cents[index] / owed, 5);
    }
  });

  it("announces the five figures in money on hover", async () => {
    const { container } = render(
      <AgedBar row={row([10_000, 20_000, 30_000, 40_000, 50_000])} />,
    );

    fireEvent.mouseMove(
      container.querySelector(".recharts-wrapper") as Element,
      {
        clientX: 300,
        clientY: 150,
      },
    );
    const tooltip = await waitFor(() => {
      const found = container.querySelector(".recharts-default-tooltip");
      expect(found).toBeTruthy();
      return found as HTMLElement;
    });

    // The same role and the same tokens the dashboard's charts carry.
    expect(tooltip.getAttribute("role")).toBe("status");
    expect(tooltip.getAttribute("aria-live")).toBe("assertive");
    expect(tooltip.getAttribute("style")).toContain("var(--color-panel)");
    expect(tooltip.getAttribute("style")).toContain("var(--color-ink)");
    // The hover band wears the page token too, not Recharts' default grey,
    // which is a near-white slab against the dark panel.
    expect(
      container.querySelector(".recharts-tooltip-cursor")?.getAttribute("fill"),
    ).toBe("var(--color-page)");
    for (const [bucket, figure] of AGING_BUCKETS.map((bucket, index) => [
      bucket,
      `$${(index + 1) * 100}`,
    ])) {
      expect(tooltip.textContent).toContain(`${bucket}: ${figure}`);
    }
  });

  it("draws nothing for a bucket with nothing in it", () => {
    const { container } = render(
      <AgedBar row={row([0, 20_000, 0, 40_000, 0])} />,
    );

    // Two buckets hold money, so two segments are drawn — the empty three
    // divide nothing and paint nothing.
    const paths = segments(container);
    expect(paths).toHaveLength(2);
    expect(paths.map((path) => path.getAttribute("fill"))).toEqual([
      AGING_COLORS["1 to 30"],
      AGING_COLORS["61 to 90"],
    ]);
  });
});
